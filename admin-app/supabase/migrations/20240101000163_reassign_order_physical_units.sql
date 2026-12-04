begin;

create or replace function public.list_order_physical_units(p_order_ids uuid[], p_include_available boolean)
returns table (id uuid, order_item_id uuid, serial_number text, motor_number text, assigned boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, i.id, u.serial_number, u.motor_number, u.order_item_id is not null
  from public.orders o
  join public.order_items i on i.order_id = o.id and i.product_type = 'ebike'
  join public.ebike_units u on (
    (u.order_item_id = i.id and o.status in ('confirmed', 'completed'))
    or (
      p_include_available and ((o.order_source = 'online' and o.status = 'awaiting_confirmation')
        or (o.status = 'confirmed' and o.completed_at is null))
      and public.current_user_has_permission('orders.manage')
      and u.variant_id = i.variant_id and u.branch_id = o.branch_id
      and u.status = 'in_stock' and u.order_item_id is null and u.transfer_id is null
    )
  )
  where auth.uid() is not null
    and (public.current_user_has_permission('orders.read') or public.current_user_has_permission('orders.manage'))
    and cardinality(p_order_ids) between 1 and 50 and o.id = any(p_order_ids)
    and public.current_user_can_access_branch(o.branch_id)
    and nullif(btrim(u.serial_number), '') is not null
    and nullif(btrim(u.motor_number), '') is not null;
$$;
create function public.reassign_order_physical_units(p_order_id uuid, p_assignments jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_expected integer;
  v_cost_setting text;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to change order units.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if v_order.status <> 'confirmed' or v_order.completed_at is not null
    or exists (select 1 from public.customer_releases where order_id = p_order_id)
    or exists (select 1 from public.ebike_warranty_handovers where order_id = p_order_id) then
    raise exception 'Only confirmed orders awaiting release can change units.';
  end if;

  select coalesce(sum(quantity), 0) into v_expected
  from public.order_items where order_id = p_order_id and product_type = 'ebike';

  if jsonb_typeof(p_assignments) is distinct from 'array' then
    raise exception 'Select a physical unit for each e-bike in this order.';
  end if;
  if v_expected not between 1 and 2970 or jsonb_array_length(p_assignments) <> v_expected then
    raise exception 'Select a physical unit for each e-bike in this order.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_assignments) a(item_id uuid, previous_unit_id uuid, unit_id uuid)
    left join public.order_items i
      on i.id = a.item_id and i.order_id = p_order_id and i.product_type = 'ebike'
    where i.id is null or a.previous_unit_id is null or a.unit_id is null
  ) or exists (
    select 1 from jsonb_to_recordset(p_assignments) a(previous_unit_id uuid, unit_id uuid)
    group by a.unit_id having count(*) > 1
  ) or exists (
    select 1 from jsonb_to_recordset(p_assignments) a(previous_unit_id uuid)
    group by a.previous_unit_id having count(*) > 1
  ) then
    raise exception 'Select a different physical unit for each e-bike in this order.';
  end if;

  -- Use the same lock order as confirmation. The branch stock total is unchanged.
  perform 1 from public.branch_inventory stock
  join public.order_items i on i.variant_id = stock.variant_id and i.order_id = p_order_id
  where stock.branch_id = v_order.branch_id and i.product_type = 'ebike'
  order by stock.variant_id for update of stock;

  perform 1 from public.ebike_units u
  where u.id in (
    select a.previous_unit_id from jsonb_to_recordset(p_assignments) a(previous_unit_id uuid)
    union select a.unit_id from jsonb_to_recordset(p_assignments) a(unit_id uuid)
  )
  order by u.id for update;

  if exists (
    select 1 from jsonb_to_recordset(p_assignments) a(item_id uuid, previous_unit_id uuid)
    left join public.ebike_units u on u.id = a.previous_unit_id and u.order_item_id = a.item_id
      and u.status = 'sold'
    where u.id is null
  ) or exists (
    select 1 from public.order_items i
    where i.order_id = p_order_id and i.product_type = 'ebike'
      and (select count(*) from jsonb_to_recordset(p_assignments) a(item_id uuid) where a.item_id = i.id) <> i.quantity
  ) then
    raise exception 'Assigned units changed before saving. Refresh and select again.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_assignments) a(item_id uuid, unit_id uuid)
    join public.order_items i on i.id = a.item_id
    left join public.ebike_units u on u.id = a.unit_id
      and u.branch_id = v_order.branch_id and u.variant_id = i.variant_id and u.transfer_id is null
      and ((u.status = 'in_stock' and u.order_item_id is null)
        or (u.status = 'sold' and u.order_item_id = i.id))
      and nullif(btrim(u.serial_number), '') is not null
      and nullif(btrim(u.motor_number), '') is not null
    where u.id is null
  ) then
    raise exception 'A selected unit is no longer available for this order. Refresh and select again.';
  end if;

  update public.ebike_units u
  set status = 'in_stock', order_item_id = null
  from jsonb_to_recordset(p_assignments) a(previous_unit_id uuid)
  where u.id = a.previous_unit_id
    and not exists (select 1 from jsonb_to_recordset(p_assignments) keep(unit_id uuid) where keep.unit_id = u.id);

  update public.ebike_units u
  set status = 'sold', order_item_id = a.item_id
  from jsonb_to_recordset(p_assignments) a(item_id uuid, unit_id uuid)
  where u.id = a.unit_id and u.status = 'in_stock';

  -- The unit status trigger replaces the exact cost allocations. Refresh the snapshot.
  v_cost_setting := coalesce(current_setting('njet.order_cost_snapshot', true), '');
  perform set_config('njet.order_cost_snapshot', 'on', true);
  update public.order_items i
  set cost_total_minor = costs.total, unit_cost_minor = round(costs.total::numeric / i.quantity)::integer
  from (
    select lines.id,
      case when sum(a.quantity) = lines.quantity and bool_and(a.unit_cost_minor is not null)
        then sum(a.unit_cost_minor::bigint * a.quantity) end as total
    from public.order_items lines
    left join public.order_item_cost_allocations a on a.order_item_id = lines.id and a.status = 'allocated'
    where lines.order_id = p_order_id and lines.id in (
      select a.item_id from jsonb_to_recordset(p_assignments) a(item_id uuid, previous_unit_id uuid, unit_id uuid)
      where a.previous_unit_id <> a.unit_id
    )
    group by lines.id, lines.quantity
  ) costs
  where i.id = costs.id;
  perform set_config('njet.order_cost_snapshot', v_cost_setting, true);
end;
$$;
revoke all on function public.reassign_order_physical_units(uuid, jsonb) from public, anon;
grant execute on function public.reassign_order_physical_units(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;