-- The existing unique order_id represents one document covering the entire sale.
-- A number can be recorded before a PDF exists. Never invent file metadata.
alter table public.order_certificates
  alter column object_path drop not null,
  alter column file_size drop not null,
  alter column template_version drop not null,
  alter column generated_at drop not null,
  alter column generated_at drop default,
  drop constraint if exists certificate_pdf_complete,
  add constraint certificate_pdf_complete check (
    num_nonnulls(object_path,file_size,template_version,generated_at) in (0,4)
  );

-- Retain conflicting historical documents for review. The RPC serializes
-- assignments even when a unique index cannot yet be built.
do $$
begin
  if exists (select 1 from public.order_certificates
             group by lower(btrim(certificate_number)) having count(*) > 1) then
    create index order_certificate_number_lookup
      on public.order_certificates(lower(btrim(certificate_number)));
    raise notice 'Existing certificate conflicts preserved. Review supabase/order-certificate-preview.sql.';
  else
    create unique index order_certificate_number_unique
      on public.order_certificates(lower(btrim(certificate_number)));
  end if;
end;
$$;

create function public.save_order_certificate_number(
  p_order_id uuid, p_number text, p_expected text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  sale public.orders;
  previous text;
  identifier text := btrim(p_number);
begin
  if auth.uid() is null or public.current_user_has_permission('orders.manage') is not true
    or not exists(select 1 from public.users u join public.roles r on r.id=u.role_id
                  where u.id=auth.uid() and r.scope='staff') then
    raise exception 'Only order managers can record certificate numbers.';
  end if;
  select * into sale from public.orders where id=p_order_id for update;
  if not found or public.current_user_can_access_branch(sale.branch_id) is not true then
    raise exception 'Order unavailable for this branch.';
  end if;
  if sale.status <> 'completed' then raise exception 'Complete the sale first.'; end if;
  if identifier is null or length(identifier) not between 1 and 80 or identifier ~ '[[:cntrl:]]' then
    raise exception 'Enter a certificate number of 1 to 80 printable characters.';
  end if;
  if not exists(select 1 from public.order_items where order_id=sale.id and product_type='ebike')
    or exists (
      select 1 from public.order_items i where i.order_id=sale.id and i.product_type='ebike'
      and i.quantity <> (select count(*) from public.ebike_units b
        where b.order_item_id=i.id and b.status='sold'
        and nullif(btrim(b.serial_number),'') is not null and nullif(btrim(b.motor_number),'') is not null)
    ) then raise exception 'Verify the serial and motor numbers for every purchased e-bike first.';
  end if;
  select certificate_number into previous from public.order_certificates where order_id=sale.id for update;
  if previous=identifier then return; end if;
  if previous is distinct from p_expected then
    raise exception 'Certificate number changed. Reopen the order and review the saved number.';
  end if;
  -- Different orders lock different sale rows. Also lock the normalized number
  -- before checking it so concurrent staff saves cannot claim it twice.
  perform pg_advisory_xact_lock(hashtextextended('order_certificate:' || lower(identifier),0));
  if exists (select 1 from public.order_certificates c
             where lower(btrim(c.certificate_number))=lower(identifier) and c.order_id<>sale.id) then
    raise exception 'That certificate number is already assigned to another order.';
  end if;
  -- A PDF with the old number must no longer be served as the current certificate.
  -- The existing audit trigger retains the previous record. No storage object is deleted.
  insert into public.order_certificates(order_id,certificate_number) values(sale.id,identifier)
  on conflict(order_id) do update set certificate_number=excluded.certificate_number,
    object_path=null,file_size=null,template_version=null,generated_at=null,generated_by=null;
exception when unique_violation then
  raise exception 'That certificate number is already assigned to another order.';
end;
$$;
revoke all on function public.save_order_certificate_number(uuid,text,text) from public,anon;
grant execute on function public.save_order_certificate_number(uuid,text,text) to authenticated;

-- Keep storage validation from 074, but never invoke its synthetic-number fallback.
alter function public.save_order_certificate(uuid,text,integer,text,text) rename to attach_order_certificate_pdf;
revoke all on function public.attach_order_certificate_pdf(uuid,text,integer,text,text) from public,anon,authenticated;
create function public.save_order_certificate(p_order_id uuid,p_object_path text,p_file_size integer,
  p_template_version text,p_certificate_number text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if nullif(btrim(p_certificate_number),'') is null then raise exception 'Enter the recorded certificate number first.'; end if;
  if not exists(select 1 from public.order_certificates where order_id=p_order_id) then
    raise exception 'Save the recorded certificate number first.';
  end if;
  perform public.save_order_certificate_number(p_order_id,p_certificate_number,null);
  perform public.attach_order_certificate_pdf(p_order_id,p_object_path,p_file_size,p_template_version,btrim(p_certificate_number));
end;
$$;
revoke all on function public.save_order_certificate(uuid,text,integer,text,text) from public,anon;
grant execute on function public.save_order_certificate(uuid,text,integer,text,text) to authenticated;

-- The historical encoder and physical-unit writes share one transaction.
alter function public.save_legacy_entry(jsonb) rename to save_legacy_entry_with_units;
revoke all on function public.save_legacy_entry_with_units(jsonb) from public,anon,authenticated;
create function public.save_legacy_entry(d jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  entry_id uuid;
  sale_id uuid;
begin
  entry_id := public.save_legacy_entry_with_units(d - 'certificate' - 'expectedCertificate');
  if nullif(btrim(d->>'certificate'),'') is not null then
    select id into sale_id from public.orders where legacy_id=entry_id;
    perform public.save_order_certificate_number(sale_id,d->>'certificate',d->>'expectedCertificate');
  end if;
  return entry_id;
end;
$$;
revoke all on function public.save_legacy_entry(jsonb) from public,anon;
grant execute on function public.save_legacy_entry(jsonb) to authenticated;

-- Enrich only the existing authorized ledger page, without a second stored copy.
alter function public.legacy_ledger(jsonb) rename to legacy_ledger_page;
revoke all on function public.legacy_ledger_page(jsonb) from public,anon,authenticated;
create function public.legacy_ledger(f jsonb) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
  with page as materialized (select public.legacy_ledger_page(f) as result)
  select jsonb_set(result,'{rows}',coalesce((
    select jsonb_agg(case when c.order_id is null then row_data
      else jsonb_set(row_data,'{details,certificate}',to_jsonb(c.certificate_number)) end order by position)
    from jsonb_array_elements(result->'rows') with ordinality as records(row_data,position)
    left join public.orders o on o.legacy_id=(row_data->>'id')::uuid
    left join public.order_certificates c on c.order_id=o.id
  ),'[]'::jsonb)) from page;
$$;
revoke all on function public.legacy_ledger(jsonb) from public,anon;
grant execute on function public.legacy_ledger(jsonb) to authenticated;
notify pgrst, 'reload schema';
