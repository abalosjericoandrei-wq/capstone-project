begin;

create or replace function public.legacy_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.legacy_admin();
  return jsonb_build_object(
    'cutoff',(select cutoff from public.legacy_settings),
    'branches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name)
      from public.branches where public.current_user_can_access_branch(id)),'[]'),
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'ebike',p.product_type='ebike','name',
      concat_ws(' / ',p.name,v.name,v.sku) || case when p.active and v.active then '' else ' (archived)' end)
      order by p.name,v.name) from public.product_variants v join public.products p on p.id=v.product_id),'[]'),
    'staff',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(u.full_name,u.email),
      'onCall',public.is_on_call_technician(u.id),'branch',u.branch_id,'technician',r.slug='technician' or exists (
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

-- Preserve the original free-text identifier. Only an unambiguous single serial
-- can seed a unit field. Never split a list or infer a motor or handover date.
create function public.legacy_unit_rows(sale public.orders)
returns table(item_id uuid, variant_id uuid, model text, variant text, position_no int,
  serial text, motor text, handed date, wheels smallint, source_text text)
language sql stable set search_path='' as $$
 select i.id,i.variant_id,i.product_name,i.variant_name,n,
   coalesce(nullif(btrim(pair->>'serial'),''),
     case when not (line ? 'units') and i.quantity=1 and btrim(line->>'serial') ~ '^[A-Za-z0-9._/-]{1,100}$'
       then btrim(line->>'serial') end),
   nullif(btrim(pair->>'motor'),''),nullif(pair->>'handover','')::date,
   (regexp_match(lower(s.name),'^[[:space:]]*([234])[[:space:]]*wheels?[[:space:]]*$'))[1]::smallint,
   case when n=1 then nullif(line->>'serial','') end
 from public.legacy_entries l
 cross join lateral jsonb_array_elements(l.details->'items') line
 join public.order_items i on i.order_id=sale.id and i.legacy_id=l.id and i.variant_id=(line->>'variant')::uuid
 join public.product_variants v on v.id=i.variant_id
 join public.products p on p.id=v.product_id
 left join public.product_subcategories s on s.id=p.subcategory_id and s.category_id=p.category_id
 cross join lateral generate_series(1,i.quantity) n
 cross join lateral (select line->'units'->(n-1) as pair) x
 where l.id=sale.legacy_id and i.product_type='ebike'
$$;
revoke all on function public.legacy_unit_rows(public.orders) from public,anon,authenticated;

-- Keep the live stock-receipt rule. A sold import requires an exact pair on
-- the authorized historical line and can never be a stock receipt.
create or replace function public.guard_new_ebike_receipt_cost()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='sold' and new.receipt_item_id is null and new.transfer_id is null then
    perform public.legacy_admin();
    if exists (
      select from public.orders o cross join lateral public.legacy_unit_rows(o) u
      where o.legacy_id::text=current_setting('njet.import_id',true) and o.status='completed'
        and o.branch_id=new.branch_id and public.current_user_can_access_branch(o.branch_id)
        and u.item_id=new.order_item_id and u.variant_id=new.variant_id
        and u.serial=new.serial_number and u.motor=new.motor_number
    ) then return new; end if;
  end if;
  if coalesce(current_setting('njet.receipt_cost_update',true),'')<>'on'
    or new.unit_cost_minor is null or new.receipt_item_id is null then
    raise exception 'New e-bike units must be recorded through a stock receipt.';
  end if;
  return new;
end;
$$;

-- The ordinary completion-date repair must never manufacture historical dates.
create or replace function public.review_original_handovers(p_apply uuid[] default '{}')
returns table(order_id uuid, item_id uuid, unit_id uuid, serial text, wheels smallint, start_on date, result text)
language plpgsql set search_path = '' as $$
declare
  sale public.orders;
  candidate record;
  apply_order boolean;
begin
  for sale in select o.* from public.orders o where o.legacy_id is null and o.status = 'completed'
    and exists (select 1 from public.order_items i where i.order_id = o.id and i.product_type = 'ebike')
    and (cardinality(p_apply) = 0 or o.id = any(p_apply)) order by o.id
  loop
    apply_order := sale.id = any(p_apply);
    if apply_order then
      select * into sale from public.orders o where o.id = sale.id and o.status = 'completed' for update;
      if not found then continue; end if;
      perform e.id from public.ebike_units e join public.order_items i on i.id = e.order_item_id
        where i.order_id = sale.id order by e.id for update of e;
    end if;
    order_id := sale.id;
    start_on := (sale.completed_at at time zone 'Asia/Manila')::date;
    for candidate in select c.*, h.order_id existing from public.original_handover_candidates(sale) c
      left join public.ebike_warranty_handovers h on h.unit_id = c.unit_id
    loop
      item_id := candidate.item_id;
      unit_id := candidate.unit_id;
      serial := candidate.serial;
      wheels := candidate.wheels;
      result := case
        when candidate.existing = sale.id then 'Already recorded'
        when candidate.existing is not null then 'Unit linked to another order'
        when start_on is null then 'Missing completion date'
        when sale.completed_at < sale.created_at or sale.completed_at > now() then 'Invalid completion date'
        when sale.handed_over_at is not null and (sale.handed_over_at at time zone 'Asia/Manila')::date <> start_on
          then 'Conflicting handover date'
        else coalesce(candidate.issue, 'Ready') end;
      if apply_order and result = 'Ready' then
        insert into public.ebike_warranty_handovers(unit_id, order_id, original_serial, wheel_count, handover_on, recorded_by)
          values (unit_id, order_id, serial, wheels, start_on, sale.handed_over_by)
          on conflict do nothing;
        result := case when found then 'Recorded' else 'Already recorded' end;
      end if;
      return next;
    end loop;
  end loop;
end;
$$;


-- Return partial units through the same staff-only projection as sold units.
drop function public.order_warranty_units(uuid);
create function public.order_warranty_units(p_order_id uuid)
returns table(unit_id uuid, model text, serial text, handover_on date, wheel_count smallint,
  variant text, motor text, deadline date, automatic boolean, pending text, identifiers text)
language sql stable security definer set search_path='' as $$
 with sale as (
   select o.* from public.orders o where o.id=p_order_id and o.status='completed'
     and public.current_user_has_permission('orders.manage') and public.current_user_can_access_branch(o.branch_id)
 )
 select e.id,i.product_name,coalesce(h.original_serial,e.serial_number),h.handover_on,h.wheel_count,
   i.variant_name,e.motor_number,public.service_warranty_deadline(h.handover_on,h.wheel_count),
   h.recorded_at=o.completed_at and h.handover_on=(o.completed_at at time zone 'Asia/Manila')::date,null::text,null::text
 from sale o join public.order_items i on i.order_id=o.id
 join public.ebike_units e on e.order_item_id=i.id
 left join public.ebike_warranty_handovers h on h.unit_id=e.id and h.order_id=o.id
 where o.legacy_id is null and i.product_type='ebike' and e.status='sold' and nullif(btrim(e.serial_number),'') is not null
 union all
 select e.id,u.model,u.serial,coalesce(h.handover_on,u.handed),coalesce(h.wheel_count,u.wheels),
   u.variant,coalesce(e.motor_number,u.motor),public.service_warranty_deadline(h.handover_on,h.wheel_count),false,
   case when h.unit_id is not null then null
     when u.serial is null or (u.motor is null and e.id is null) then 'Incomplete unit identifiers'
     when e.id is null then 'Physical unit needs verification'
     when u.handed is null then 'Original handover date missing'
     when u.wheels is null then 'Product wheel count missing'
     else 'Handover needs verification' end,u.source_text
 from sale o cross join lateral public.legacy_unit_rows(o::public.orders) u
 left join public.ebike_units e on e.order_item_id=u.item_id and e.variant_id=u.variant_id
   and upper(e.serial_number)=upper(u.serial) and (u.motor is null or upper(e.motor_number)=upper(u.motor))
   and e.status='sold' and e.branch_id=o.branch_id and e.transfer_id is null
 left join public.ebike_warranty_handovers h on h.unit_id=e.id and h.order_id=o.id
 where o.legacy_id is not null
 order by 2,3,1;
$$;
revoke all on function public.order_warranty_units(uuid) from public,anon;
grant execute on function public.order_warranty_units(uuid) to authenticated;
-- Accountless contacts are grouped by the explicitly selected historical identity.
create or replace function public.legacy_contacts(q text, page_number integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.legacy_admin();
  if public.current_user_has_permission('crm.read') is not true then raise exception 'CRM access required.'; end if;
  return (
    with bikes as (
      select o.legacy_id,jsonb_agg(jsonb_build_object('model',i.product_name,'serial',b.serial_number,
        'motor',b.motor_number) order by b.serial_number) as units,
        string_agg(concat_ws(' ',b.serial_number,b.motor_number),' ') as identifiers
      from public.orders o join public.order_items i on i.order_id=o.id
      join public.ebike_units b on b.order_item_id=i.id
      where o.legacy_id is not null and o.status='completed' and o.customer_id is null
        and b.status='sold' and public.current_user_can_access_branch(o.branch_id)
      group by o.legacy_id
    ), visible as (
      select e.*, b.name branch, bikes.units, bikes.identifiers from public.legacy_entries e join public.branches b on b.id=e.branch_id
      left join bikes on bikes.legacy_id=e.id
      where offline_customer_id is not null and public.current_user_can_access_branch(e.branch_id)
    ), contacts as (
      select offline_customer_id from visible
      where strpos(lower(concat_ws(' ',reference,identifiers,details->>'name',details->>'phone')),lower(q))>0
      group by offline_customer_id order by max(business_at) desc,offline_customer_id
      limit 21 offset (page_number-1)*20
    ), grouped as (
      select offline_customer_id as id, max(business_at) as latest,
        jsonb_agg(jsonb_build_object('name',details->>'name','phone',details->>'phone',
          'units',coalesce(units,'[]'::jsonb),'branch',branch,'date',business_at,'reference',reference,'kind',kind,'status',details->>'status')
          order by business_at desc) as history
      from visible join contacts using (offline_customer_id) group by offline_customer_id
    )
    select coalesce(jsonb_agg(grouped order by latest desc,id),'[]') from grouped
  );
end;
$$;
commit;
