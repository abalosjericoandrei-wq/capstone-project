begin;

-- Shared by the locked completion RPCs and the owner-only historical repair.
create function public.original_handover_candidates(p_order public.orders)
returns table(item_id uuid, unit_id uuid, serial text, wheels smallint, issue text)
language sql stable set search_path = '' as $$
  select i.id, e.id, e.serial_number, w.n,
    case
      when count(e.id) over (partition by i.id) <> i.quantity
        then 'Assigned E-bike units changed. Refresh the order and check the serials.'
      when e.status is distinct from 'sold' or e.branch_id is distinct from p_order.branch_id
        or e.variant_id is distinct from i.variant_id or e.transfer_id is not null
        or nullif(btrim(e.serial_number), '') is null or nullif(btrim(e.motor_number), '') is null
        then 'Check the sold unit, branch, variant, serial and motor number before release.'
      when w.n is null then 'Set the E-bike product subcategory to 2 Wheels, 3 Wheels or 4 Wheels before release.'
    end
  from public.order_items i
  left join public.ebike_units e on e.order_item_id = i.id
  left join public.product_variants v on v.id = i.variant_id
  left join public.products p on p.id = v.product_id
  left join public.product_subcategories s on s.id = p.subcategory_id and s.category_id = p.category_id
  cross join lateral (select (regexp_match(lower(s.name), '^[[:space:]]*([234])[[:space:]]*wheels?[[:space:]]*$'))[1]::smallint n) w
  where i.order_id = p_order.id and i.product_type = 'ebike';
$$;

-- Retain migration 199's release checks and unique per-unit insert. Client data
-- is a stale-selection guard only. Never accept a client-supplied start date.
alter function public.record_order_release_handovers(public.orders,boolean,jsonb,date)
  rename to insert_verified_release_handovers;

create function public.record_order_release_handovers(
  p_order public.orders, p_handed_over boolean, p_unit_handovers jsonb, p_handover_on date
) returns timestamptz language plpgsql set search_path = '' as $$
declare
  expected jsonb;
  problem text;
begin
  if p_handover_on is not null and p_handover_on <> (now() at time zone 'Asia/Manila')::date then
    raise exception 'The handover date must match order completion.';
  end if;
  if p_order.completed_at is not null then
    raise exception 'This order already has a completion timestamp. Review the order before release.';
  end if;
  perform e.id from public.ebike_units e join public.order_items i on i.id = e.order_item_id
    where i.order_id = p_order.id order by e.id for update of e;
  select coalesce(jsonb_agg(jsonb_build_object('unit_id', unit_id, 'wheel_count', wheels)), '[]'), min(issue)
    into expected, problem from public.original_handover_candidates(p_order);
  if problem is not null then raise exception '%', problem; end if;
  if jsonb_typeof(p_unit_handovers) is distinct from 'array' or
    not (expected <@ p_unit_handovers and expected @> p_unit_handovers) or
    jsonb_array_length(expected) <> jsonb_array_length(p_unit_handovers) then
    raise exception 'Assigned E-bike units changed. Refresh the order and check the serials.';
  end if;
  return public.insert_verified_release_handovers(p_order, p_handed_over, expected, null);
end;
$$;

create function public.audit_original_handover() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs(actor_id, action, table_name, record_id, new_data)
  values (auth.uid(), 'insert', tg_table_name, new.unit_id::text, to_jsonb(new) - 'original_serial');
  return new;
end;
$$;
create trigger audit_original_handover after insert on public.ebike_warranty_handovers
  for each row execute function public.audit_original_handover();

-- Execute as database owner only. Preview by default. Apply only reviewed order IDs.
create function public.review_original_handovers(p_apply uuid[] default '{}')
returns table(order_id uuid, item_id uuid, unit_id uuid, serial text, wheels smallint, start_on date, result text)
language plpgsql set search_path = '' as $$
declare
  sale public.orders;
  candidate record;
  apply_order boolean;
begin
  for sale in select o.* from public.orders o where o.status = 'completed'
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

revoke all on function public.original_handover_candidates(public.orders),
  public.record_order_release_handovers(public.orders,boolean,jsonb,date),
  public.insert_verified_release_handovers(public.orders,boolean,jsonb,date),
  public.audit_original_handover(), public.review_original_handovers(uuid[]) from public, anon, authenticated, service_role;

drop function public.order_warranty_units(uuid);
create function public.order_warranty_units(p_order_id uuid)
returns table(unit_id uuid, model text, serial text, handover_on date, wheel_count smallint,
  variant text, motor text, deadline date, automatic boolean)
language sql stable security definer set search_path = '' as $$
  select e.id, i.product_name, coalesce(h.original_serial, e.serial_number), h.handover_on, h.wheel_count,
    i.variant_name, e.motor_number, public.service_warranty_deadline(h.handover_on, h.wheel_count),
    h.recorded_at = o.completed_at and h.handover_on = (o.completed_at at time zone 'Asia/Manila')::date
  from public.orders o join public.order_items i on i.order_id = o.id
  join public.ebike_units e on e.order_item_id = i.id
  left join public.ebike_warranty_handovers h on h.unit_id = e.id and h.order_id = o.id
  where o.id = p_order_id and o.status = 'completed' and i.product_type = 'ebike'
    and e.status = 'sold' and nullif(btrim(e.serial_number), '') is not null
    and public.current_user_has_permission('orders.manage')
    and public.current_user_can_access_branch(o.branch_id)
  order by i.product_name, e.serial_number, e.id;
$$;
revoke all on function public.order_warranty_units(uuid) from public, anon;
grant execute on function public.order_warranty_units(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
