begin;

alter table public.inventory_movements drop constraint inventory_movements_movement_type_check;
alter table public.inventory_movements add constraint inventory_movements_movement_type_check check (movement_type in (
  'opening_balance', 'adjustment', 'order_confirmed', 'order_cancelled', 'order_reservation_released',
  'serial_identified', 'serial_stock_received', 'stock_received', 'transfer_dispatched', 'transfer_received',
  'warranty_return_received', 'warranty_replacement_reserved', 'warranty_reservation_released', 'warranty_replacement_handed_over'
));

-- Release restores the original non-serialized cost batches just like cancellation.
-- Keep a distinct movement type and attach the workflow reason to the existing order audit row.
do $$
declare
  v_batches text := pg_get_functiondef('public.sync_inventory_stock_batches()'::regprocedure);
  v_audit text := replace(pg_get_functiondef('public.log_commerce_order_audit_event()'::regprocedure), chr(13), '');
begin
  if position($match$elsif v_type = 'order_cancelled' then$match$ in v_batches) = 0
    or position('record_id, old_data, new_data' in v_audit) = 0
    or position('v_old,' || chr(10) || '    v_new' in v_audit) = 0 then
    raise exception 'Could not safely extend order reservation and audit triggers.';
  end if;
  execute replace(v_batches, $match$elsif v_type = 'order_cancelled' then$match$,
    $new$elsif v_type in ('order_cancelled', 'order_reservation_released') then$new$);
  v_audit := replace(v_audit, 'record_id, old_data, new_data', 'record_id, old_data, new_data, metadata');
  execute replace(v_audit, 'v_old,' || chr(10) || '    v_new',
    $new$v_old,
    v_new,
    coalesce(nullif(current_setting('njet.order_workflow_audit', true), '')::jsonb, '{}'::jsonb)$new$);
end;
$$;

create function public.release_order_reservation(p_order_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to release order stock.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is null
    or not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if v_order.status <> 'confirmed' or v_order.completed_at is not null
    or exists (select 1 from public.customer_releases where order_id = p_order_id)
    or exists (select 1 from public.ebike_warranty_handovers where order_id = p_order_id) then
    raise exception 'Only confirmed orders awaiting release can release reserved stock.';
  end if;

  perform 1 from public.branch_inventory stock
  join public.order_items item on item.variant_id = stock.variant_id and item.order_id = p_order_id
  where stock.branch_id = v_order.branch_id
  order by stock.variant_id for update of stock;
  if not found or exists (
    select 1 from public.order_items item
    left join public.branch_inventory stock on stock.branch_id = v_order.branch_id and stock.variant_id = item.variant_id
    where item.order_id = p_order_id and stock.variant_id is null
  ) then
    raise exception 'Inventory records are missing; the stock reservation was not released.';
  end if;

  perform 1 from public.ebike_units u
  join public.order_items item on item.id = u.order_item_id
  where item.order_id = p_order_id order by u.id for update of u;
  if exists (
    select 1 from public.order_items item
    where item.order_id = p_order_id and item.product_type = 'ebike'
      and (select count(*) from public.ebike_units u where u.order_item_id = item.id) <> item.quantity
  ) or exists (
    select 1 from public.ebike_units u
    join public.order_items item on item.id = u.order_item_id
    where item.order_id = p_order_id and (
      item.product_type <> 'ebike' or u.status <> 'sold' or u.transfer_id is not null
      or u.branch_id is distinct from v_order.branch_id or u.variant_id is distinct from item.variant_id
    )
  ) then
    raise exception 'Assigned unit records are incomplete; the stock reservation was not released.';
  end if;

  update public.ebike_units u
  set status = 'in_stock', order_item_id = null
  from public.order_items item
  where item.id = u.order_item_id and item.order_id = p_order_id;

  perform set_config('njet.inventory_type', 'order_reservation_released', true);
  perform set_config('njet.inventory_reference', p_order_id::text, true);
  update public.branch_inventory stock
  set stock = stock.stock + item.quantity
  from public.order_items item
  where item.order_id = p_order_id and stock.branch_id = v_order.branch_id and stock.variant_id = item.variant_id;
  perform set_config('njet.inventory_type', '', true);
  perform set_config('njet.inventory_reference', '', true);

  if exists (
    select 1 from public.order_item_cost_allocations a
    join public.order_items item on item.id = a.order_item_id
    where item.order_id = p_order_id and a.status <> 'released'
  ) then
    raise exception 'Active cost allocations remain; the stock reservation was not released.';
  end if;

  perform set_config('njet.order_cost_snapshot', 'on', true);
  update public.order_items set unit_cost_minor = null, cost_total_minor = null where order_id = p_order_id;
  perform set_config('njet.order_cost_snapshot', 'off', true);

  perform set_config('njet.order_workflow_audit', jsonb_build_object('event', 'order_reservation_released')::text, true);
  update public.orders
  set status = 'awaiting_confirmation', confirmed_at = null, confirmed_by = null
  where id = p_order_id;
  perform set_config('njet.order_workflow_audit', '', true);
end;
$$;

-- Branch staff can hand off orders they manage at their own branch, like outbound stock dispatch.
-- The destination receives only the order. Physical stock remains at its current branch.
create function public.transfer_order_branch(
  p_order_id uuid, p_target_branch_id uuid, p_reason text default null
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_target_name text;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to transfer orders.';
  end if;
  p_reason := nullif(regexp_replace(p_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  if char_length(p_reason) > 500 then
    raise exception 'Transfer reasons must be 500 characters or fewer.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if v_order.status not in ('awaiting_payment', 'awaiting_confirmation', 'confirmed')
    or v_order.completed_at is not null
    or exists (select 1 from public.customer_releases where order_id = p_order_id)
    or exists (select 1 from public.ebike_warranty_handovers where order_id = p_order_id) then
    raise exception 'Only active orders awaiting release can transfer branches.';
  end if;
  if v_order.status = 'confirmed' or v_order.confirmed_at is not null or exists (
    select 1 from public.ebike_units u join public.order_items i on i.id = u.order_item_id
    where i.order_id = p_order_id
  ) or exists (
    select 1 from public.order_item_cost_allocations a join public.order_items i on i.id = a.order_item_id
    where i.order_id = p_order_id and a.status <> 'released'
  ) then
    raise exception 'Release reserved stock first before transferring to another branch.';
  end if;

  select name into v_target_name from public.branches
  where id = p_target_branch_id and active and id is distinct from v_order.branch_id
  for share;
  if not found then
    raise exception 'Choose a different active destination branch.';
  end if;

  perform set_config('njet.order_workflow_audit', jsonb_strip_nulls(jsonb_build_object(
    'event', 'order_branch_transferred', 'reason', p_reason
  ))::text, true);
  update public.orders set branch_id = p_target_branch_id, branch_name = v_target_name
  where id = p_order_id;
  perform set_config('njet.order_workflow_audit', '', true);
end;
$$;

create function public.list_order_transfer_branches(p_order_id uuid)
returns table (id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.id, b.name
  from public.orders o
  join public.branches b on b.active and b.id is distinct from o.branch_id
  where o.id = p_order_id and o.status in ('awaiting_payment', 'awaiting_confirmation')
    and o.completed_at is null and auth.uid() is not null
    and public.current_user_has_permission('orders.manage')
    and public.current_user_can_access_branch(o.branch_id)
  order by b.name, b.id
  limit 200;
$$;

revoke all on function public.release_order_reservation(uuid), public.transfer_order_branch(uuid, uuid, text),
  public.list_order_transfer_branches(uuid) from public, anon, authenticated;
grant execute on function public.release_order_reservation(uuid), public.transfer_order_branch(uuid, uuid, text),
  public.list_order_transfer_branches(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;