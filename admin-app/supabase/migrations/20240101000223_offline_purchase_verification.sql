begin;

-- A branch manager checks the original receipt and physical serial in person.
-- Never search for an account by contact details or equate two null customer IDs.
create function public.verify_offline_purchase(p_appointment_id uuid,p_serial text,p_receipt text,p_verified boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  a public.service_appointments;
  c public.service_warranty_cases;
  bike record;
begin
  if auth.uid() is null or p_verified is not true
    or public.current_user_has_permission('service_appointments.manage') is not true then
    raise exception 'Staff ownership verification required.';
  end if;
  select * into a from public.service_appointments where id=p_appointment_id
    and customer_id is null and legacy_id is null and public.current_user_can_access_branch(branch_id)
    and status in ('requested','confirmed','in_service','ready_for_pickup') for update;
  if not found then raise exception 'Choose an accessible offline appointment.'; end if;

  select b.id,b.serial_number,o.id as sale into strict bike
  from public.orders o join public.order_invoices inv on inv.order_id=o.id
  join public.legacy_entries l on l.id=o.legacy_id and l.offline_customer_id is not null
  join public.order_items i on i.order_id=o.id and i.legacy_id=l.id and i.product_type='ebike'
  join public.ebike_units original on original.order_item_id=i.id and original.status='sold'
  left join public.service_warranty_exchanges x on x.original_unit_id=original.id
  join public.ebike_units b on b.id=case when x.completed_at is not null then x.replacement_unit_id else original.id end
  where o.customer_id is null and o.status='completed' and public.current_user_can_access_branch(o.branch_id)
    and lower(inv.invoice_no)=lower(btrim(p_receipt)) and upper(b.serial_number)=upper(btrim(p_serial))
    and (x.completed_at is null or b.status='warranty_replacement')
  for update of o,inv,original,b;

  insert into public.service_warranty_cases(appointment_id,submitted_at) values(a.id,a.created_at)
    on conflict(appointment_id) do nothing;
  select * into strict c from public.service_warranty_cases where appointment_id=a.id for update;
  if c.unit_id=bike.id and c.original_order_id=bike.sale then return; end if;
  if c.replacement_serial is not null or exists(select from public.service_warranty_exchanges where appointment_id=a.id) then
    raise exception 'Cannot change an exchanged bike.';
  end if;
  update public.service_warranty_cases set unit_id=bike.id,original_order_id=bike.sale,original_serial=bike.serial_number,
    decision='under_review',decision_note=null,decided_at=null,decided_by=null where appointment_id=a.id;
  insert into public.audit_logs(actor_id,action,table_name,record_id,new_data)
    values(auth.uid(),'update','service_warranty_cases',a.id::text,jsonb_build_object('verified_offline_unit',bike.id,'order',bike.sale));
exception when no_data_found or too_many_rows then
  raise exception 'Check the original receipt, customer and physical serial.';
end;
$$;
revoke all on function public.verify_offline_purchase(uuid,text,text,boolean) from public,anon;
grant execute on function public.verify_offline_purchase(uuid,text,text,boolean) to authenticated;

-- Only a previously verified case authorizes offline staff projections and exchanges.
create function public.verified_offline_order(job uuid,sale uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(
    select from public.service_warranty_cases c join public.service_appointments a on a.id=c.appointment_id
    join public.orders o on o.id=c.original_order_id
    join public.legacy_entries l on l.id=o.legacy_id and l.offline_customer_id is not null
    join public.ebike_units b on b.id=public.original_warranty_unit(c.unit_id)
    join public.order_items i on i.id=b.order_item_id and i.order_id=o.id
    where c.appointment_id=job and o.id=sale and o.status='completed' and o.customer_id is null
      and a.customer_id is null and a.legacy_id is null
  )
$$;
revoke all on function public.verified_offline_order(uuid,uuid) from public,anon,authenticated;

-- Retain installed on-call permissions, exchange locks, tokens and customer projections.
do $$
declare body text; patch record;
begin
  for patch in select * from (values
    -- Manual verification is already available to managers on confirmed bookings.
    ('public.start_service_warranty_review(uuid)',
      'v_status not in (''requested'', ''in_service'', ''ready_for_pickup'')',
      'v_status not in (''requested'', ''confirmed'', ''in_service'', ''ready_for_pickup'')'),
    ('public.service_warranty_details(uuid)','and o.customer_id = a.customer_id',
      'and (o.customer_id = a.customer_id or public.verified_offline_order(a.id,o.id))'),
    ('public.warranty_snapshot(text,uuid)','h.unit_id=target and o.customer_id=a.customer_id',
      'h.unit_id=target and (o.customer_id=a.customer_id or public.verified_offline_order(a.id,o.id))'),
    ('public.preview_staff_service_warranty(uuid)','o.customer_id = b.customer_id and o.status',
      '(o.customer_id = b.customer_id or (b.unit_id is not null and public.verified_offline_order(p_appointment_id,o.id))) and o.status'),
    ('public.manage_service_warranty_exchange(uuid,text,text,date,text,uuid,uuid)',
      'if not found or v_appointment.customer_id is null then',
      'if not found or (v_appointment.customer_id is null and not exists(select from public.service_warranty_cases c
        where c.appointment_id=p_appointment_id and public.verified_offline_order(p_appointment_id,c.original_order_id))) then'),
    ('public.manage_service_warranty_exchange(uuid,text,text,date,text,uuid,uuid)',
      'and o.customer_id = v_appointment.customer_id',
      'and (o.customer_id = v_appointment.customer_id or public.verified_offline_order(p_appointment_id,o.id))')
  ) p(signature,needle,replacement) loop
    body:=pg_get_functiondef(patch.signature::regprocedure);
    if strpos(body,patch.needle)=0 then raise exception 'Review installed function % before migration.',patch.signature; end if;
    execute replace(body,patch.needle,patch.replacement);
  end loop;
end;
$$;
notify pgrst,'reload schema';
commit;
