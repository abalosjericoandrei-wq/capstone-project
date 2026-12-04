begin;

create or replace function public.confirm_commerce_order(p_order_id uuid, p_unit_assignments jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_updated integer;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to confirm orders.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.status <> 'awaiting_confirmation' then
    raise exception 'This order is not awaiting confirmation.';
  end if;
  if not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if v_order.order_source = 'online' then
    p_unit_assignments := coalesce(p_unit_assignments, '[]'::jsonb);
    if (case when jsonb_typeof(p_unit_assignments) = 'array' then jsonb_array_length(p_unit_assignments) > 2970 else true end) then
      raise exception 'Select a physical unit for each e-bike in this order.';
    end if;

    if exists (
      select 1 from jsonb_to_recordset(p_unit_assignments) a(item_id uuid, unit_id uuid)
      where a.unit_id is null or not exists (
        select 1 from public.order_items i
        where i.id = a.item_id and i.order_id = p_order_id and i.product_type = 'ebike'
      )
    ) or exists (
      select 1 from jsonb_to_recordset(p_unit_assignments) a(item_id uuid, unit_id uuid)
      group by a.unit_id having count(*) > 1
    ) then
      raise exception 'Select a different physical unit for each e-bike in this order.';
    end if;
  end if;

  if v_order.order_source = 'online' and exists (
    select 1 from public.order_items i
    where i.order_id = p_order_id and i.product_type = 'ebike'
  ) and not exists (
    select 1 from public.order_documents d
    where d.order_id = p_order_id and d.kind = 'identity'
  ) then
    raise exception 'Verify the e-bike customer identity documents before confirming.';
  end if;
  if v_order.order_source = 'online'
    and (v_order.payment_method = 'online' or (v_order.payment_method = 'home_credit' and v_order.home_credit_downpayment_due_minor > 0)) and not exists (
      select 1 from public.order_documents d
      where d.order_id = p_order_id and d.kind = 'payment_proof'
    ) then
    raise exception 'Verify the payment proof before confirming.';
  end if;

  perform 1
  from public.branch_inventory stock
  join public.order_items item on item.variant_id = stock.variant_id
  where item.order_id = p_order_id and stock.branch_id = v_order.branch_id
  order by stock.variant_id
  for update of stock;
  if exists (
    select 1 from public.order_items item
    left join public.branch_inventory stock
      on stock.branch_id = v_order.branch_id and stock.variant_id = item.variant_id
    where item.order_id = p_order_id
      and (stock.stock is null or stock.stock < item.quantity)
  ) then
    raise exception 'Stock changed before confirmation. Adjust inventory or cancel this order.';
  end if;

  for v_item in
    select id, variant_id, quantity from public.order_items
    where order_id = p_order_id and product_type = 'ebike'
    order by variant_id
  loop
    if v_order.order_source = 'online' then
      if (select count(*) from jsonb_to_recordset(p_unit_assignments) a(item_id uuid, unit_id uuid)
          where a.item_id = v_item.id) <> v_item.quantity then
        raise exception 'Select a physical unit for each e-bike in this order.';
      end if;

      update public.ebike_units u
      set status = 'sold', order_item_id = v_item.id
      from jsonb_to_recordset(p_unit_assignments) a(item_id uuid, unit_id uuid)
      where a.item_id = v_item.id and u.id = a.unit_id
        and u.branch_id = v_order.branch_id and u.variant_id = v_item.variant_id
        and u.status = 'in_stock' and u.order_item_id is null and u.transfer_id is null
        and nullif(btrim(u.serial_number), '') is not null
        and nullif(btrim(u.motor_number), '') is not null;
      get diagnostics v_updated = row_count;
      if v_updated <> v_item.quantity then
        raise exception 'A selected unit is no longer available for this order. Refresh and select again.';
      end if;
    else
      update public.ebike_units
      set status = 'sold', order_item_id = v_item.id
      where id in (
        select u.id from public.ebike_units u
        where u.variant_id = v_item.variant_id
          and u.branch_id = v_order.branch_id
          and u.status = 'in_stock' and u.order_item_id is null
        order by u.created_at, u.id
        for update skip locked
        limit v_item.quantity
      );
      get diagnostics v_updated = row_count;
      if v_updated <> v_item.quantity then
        raise exception 'There are not enough identified e-bike units to confirm this order.';
      end if;
    end if;
  end loop;

  perform set_config('njet.inventory_type', 'order_confirmed', true);
  perform set_config('njet.inventory_reference', p_order_id::text, true);
  update public.branch_inventory stock
  set stock = stock.stock - item.quantity
  from public.order_items item
  where item.order_id = p_order_id
    and stock.branch_id = v_order.branch_id
    and stock.variant_id = item.variant_id;
  update public.orders
  set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
  where id = p_order_id;
end;
$$;

-- Keep the existing walk-in caller. Online e-bikes still require explicit assignments.
create or replace function public.confirm_commerce_order(p_order_id uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  select public.confirm_commerce_order(p_order_id, null::jsonb);
$$;
revoke all on function public.confirm_commerce_order(uuid, jsonb) from public, anon;
grant execute on function public.confirm_commerce_order(uuid, jsonb) to authenticated;

create function public.list_order_physical_units(p_order_ids uuid[], p_include_available boolean)
returns table (id uuid, order_item_id uuid, serial_number text, motor_number text, assigned boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, i.id, u.serial_number, u.motor_number, u.order_item_id is not null
  from public.orders o
  join public.order_items i on i.order_id = o.id and i.product_type = 'ebike'
  join public.ebike_units u on (
    (u.order_item_id = i.id and o.status in ('confirmed', 'completed'))
    or (
      p_include_available and o.order_source = 'online' and o.status = 'awaiting_confirmation'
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
revoke all on function public.list_order_physical_units(uuid[], boolean) from public, anon;
grant execute on function public.list_order_physical_units(uuid[], boolean) to authenticated;

notify pgrst, 'reload schema';
commit;