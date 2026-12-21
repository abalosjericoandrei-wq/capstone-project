create function public.legacy_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.legacy_admin();
  return jsonb_build_object(
    'cutoff',(select cutoff from public.legacy_settings),
    'branches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name)
      from public.branches where public.current_user_can_access_branch(id)),'[]'),
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',
      concat_ws(' / ',p.name,v.name,v.sku) || case when p.active and v.active then '' else ' (archived)' end)
      order by p.name,v.name) from public.product_variants v join public.products p on p.id=v.product_id),'[]'),
    'staff',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(u.full_name,u.email),
      'branch',u.branch_id,'technician',r.slug='technician' or exists (
        select 1 from public.role_permissions rp where rp.role_id=r.id and rp.permission_key='service_appointments.work'))
      order by u.full_name) from public.users u join public.roles r on r.id=u.role_id where r.scope='staff'),'[]'),
    'customers',coalesce((select jsonb_agg(c order by c.name) from (
      select u.id,null::uuid offline,coalesce(u.full_name,'') name,coalesce(u.phone_number,'') phone,coalesce(u.street_address,'') address
      from public.users u join public.roles r on r.id=u.role_id where r.scope='customer'
      union all
      (select distinct on (offline_customer_id) null::uuid,offline_customer_id,details->>'name',
        details->>'phone',coalesce(details->>'address','')
        from public.legacy_entries where nullif(details->>'customer','') is null
          and public.current_user_can_access_branch(branch_id)
        order by offline_customer_id,encoded_at desc)
    ) c),'[]')
  );
end;
$$;
create function public.legacy_ledger(f jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.legacy_admin();
  return (
    with matched as materialized (
      select id,reference,revision,encoded_at,encoded_by,business_at,details
      from public.legacy_entries
      where kind=f->>'kind' and public.current_user_can_access_branch(branch_id)
        and (f->>'branch'='' or branch_id=nullif(f->>'branch','')::uuid)
        and (f->>'status'='' or details->>'status'=f->>'status')
        and (f->>'from'='' or business_at >= nullif(f->>'from','')::date::timestamp at time zone 'Asia/Manila')
        and (f->>'to'='' or business_at < (nullif(f->>'to','')::date+1)::timestamp at time zone 'Asia/Manila')
        and strpos(lower(concat_ws(' ',reference,details->>'name',details->>'phone',details->>'serial')),
          lower(f->>'search'))>0
    ), page as (
      select * from matched order by business_at desc,id limit 20 offset 20*((f->>'page')::integer-1)
    )
    select jsonb_build_object('total',(select count(*) from matched),
      'rows',coalesce((select jsonb_agg(page order by business_at desc,id) from page),'[]'))
  );
end;
$$;
revoke all on function public.legacy_options(),public.legacy_ledger(jsonb) from public,anon;
grant execute on function public.legacy_options(),public.legacy_ledger(jsonb) to authenticated;
-- Accountless contacts are grouped by the explicitly selected historical identity.
create function public.legacy_contacts(q text, page_number integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.legacy_admin();
  if public.current_user_has_permission('crm.read') is not true then raise exception 'CRM access required.'; end if;
  return (
    with visible as (
      select e.*, b.name branch from public.legacy_entries e join public.branches b on b.id=e.branch_id
      where offline_customer_id is not null and public.current_user_can_access_branch(e.branch_id)
    ), contacts as (
      select offline_customer_id from visible
      where strpos(lower(concat_ws(' ',reference,details->>'name',details->>'phone')),lower(q))>0
      group by offline_customer_id order by max(business_at) desc,offline_customer_id
      limit 21 offset (page_number-1)*20
    ), grouped as (
      select offline_customer_id as id, max(business_at) as latest,
        jsonb_agg(jsonb_build_object('name',details->>'name','phone',details->>'phone',
          'branch',branch,'date',business_at,'reference',reference,'kind',kind,'status',details->>'status')
          order by business_at desc) as history
      from visible join contacts using (offline_customer_id) group by offline_customer_id
    )
    select coalesce(jsonb_agg(grouped order by latest desc,id),'[]') from grouped
  );
end;
$$;
revoke all on function public.legacy_contacts(text,integer) from public,anon;
grant execute on function public.legacy_contacts(text,integer) to authenticated;
notify pgrst,'reload schema';
