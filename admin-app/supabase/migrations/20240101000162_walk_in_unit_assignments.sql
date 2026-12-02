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

-- Both priced walk-in entry points retain p_items through the shared creator.
-- Map the submitted variant line to its new order item before reserving stock.
do $$
declare
  v_body text := pg_get_functiondef(
    'public.create_walk_in_sale_unpriced(text,text,uuid,text,text,text,integer,text,text,text,text,text,jsonb)'::regprocedure
  );
  v_old text := 'perform public.confirm_commerce_order(v_order_id);';
  v_new text := $confirm$perform public.confirm_commerce_order(v_order_id, (
    select coalesce(jsonb_agg(jsonb_build_object('item_id', item.id, 'unit_id', chosen.id)), '[]'::jsonb)
    from jsonb_to_recordset(p_items) line(variant_id uuid, unit_ids uuid[])
    join public.order_items item on item.order_id = v_order_id and item.variant_id = line.variant_id
    cross join lateral unnest(line.unit_ids) chosen(id)
  ));$confirm$;
begin
  if position(v_old in v_body) = 0 then
    raise exception 'Could not safely update the walk-in unit confirmation.';
  end if;
  execute replace(v_body, v_old, v_new);
end;
$$;

create function public.list_walk_in_physical_units(p_branch_id uuid, p_variant_ids uuid[])
returns table (id uuid, variant_id uuid, serial_number text, motor_number text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.variant_id, u.serial_number, u.motor_number
  from public.ebike_units u
  join public.branches b on b.id = u.branch_id and b.active
  join public.product_variants v on v.id = u.variant_id and v.active
  join public.products p on p.id = v.product_id and p.active and p.product_type = 'ebike'
  where auth.uid() is not null and public.current_user_has_permission('orders.manage')
    and public.current_user_can_access_branch(p_branch_id)
    and cardinality(p_variant_ids) between 1 and 1000 and u.variant_id = any(p_variant_ids)
    and u.branch_id = p_branch_id and u.status = 'in_stock'
    and u.order_item_id is null and u.transfer_id is null
    and nullif(btrim(u.serial_number), '') is not null
    and nullif(btrim(u.motor_number), '') is not null;
$$;
revoke all on function public.list_walk_in_physical_units(uuid, uuid[]) from public, anon;
grant execute on function public.list_walk_in_physical_units(uuid, uuid[]) to authenticated;

notify pgrst, 'reload schema';
commit;