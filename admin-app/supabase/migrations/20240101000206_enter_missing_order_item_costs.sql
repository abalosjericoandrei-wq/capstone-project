-- Historical cost entry uses the existing snapshot fields and order item audit trigger.
create function public.lock_completed_order_for_cost_entry(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to enter order costs.' using errcode = '42501';
  end if;

  select * into v_order from public.orders
  where id = p_order_id and public.current_user_can_access_branch(branch_id)
  for update;

  if not found then
    raise exception 'You are not allowed to access this order.' using errcode = '42501';
  end if;
  if v_order.status <> 'completed' then
    raise exception 'Only completed orders can have missing costs entered.';
  end if;
end;
$$;

create function public.get_completed_order_item_costs(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.lock_completed_order_for_cost_entry(p_order_id);

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id,
      'product_name', i.product_name,
      'sku', i.sku,
      'quantity', i.quantity,
      'unit_price_minor', i.unit_price_minor,
      'unit_cost_minor', i.unit_cost_minor,
      'cost_total_minor', i.cost_total_minor
    ) order by i.created_at, i.id), '[]'::jsonb)
    from public.order_items i
    where i.order_id = p_order_id
  );
end;
$$;

create function public.record_missing_order_item_costs(
  p_order_id uuid,
  p_items jsonb,
  p_confirm_zero boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_previous_guard text;
begin
  perform public.lock_completed_order_for_cost_entry(p_order_id);

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Enter a valid unit cost for every missing item.';
  end if;
  if jsonb_array_length(p_items) = 0 or exists (
    select 1 from jsonb_to_recordset(p_items) as i(item_id uuid, unit_cost_minor integer)
    where i.item_id is null or i.unit_cost_minor is null or i.unit_cost_minor < 0
      or (i.unit_cost_minor = 0 and p_confirm_zero is distinct from true)
  ) then
    raise exception 'Enter a valid unit cost and explicitly confirm any zero costs.';
  end if;

  -- The parent lock serializes requests for the same order. The row predicates
  -- also preserve an existing snapshot if another writer fills it concurrently.
  v_previous_guard := current_setting('njet.order_cost_snapshot', true);
  perform set_config('njet.order_cost_snapshot', 'on', true);
  update public.order_items target
  set unit_cost_minor = input.unit_cost_minor,
      cost_total_minor = input.unit_cost_minor::bigint * target.quantity
  from jsonb_to_recordset(p_items) as input(item_id uuid, unit_cost_minor integer)
  where target.order_id = p_order_id and target.id = input.item_id
    and target.unit_cost_minor is null and target.cost_total_minor is null;
  get diagnostics v_count = row_count;
  perform set_config('njet.order_cost_snapshot', coalesce(v_previous_guard, ''), true);

  if v_count <> jsonb_array_length(p_items) or exists (
    select 1 from public.order_items
    where order_id = p_order_id and unit_cost_minor is null and cost_total_minor is null
  ) then
    raise exception 'Order costs changed or the submission is incomplete. Reopen the dialog and try again.';
  end if;
end;
$$;

revoke all on function public.lock_completed_order_for_cost_entry(uuid) from public, anon, authenticated;
revoke all on function public.get_completed_order_item_costs(uuid) from public, anon;
revoke all on function public.record_missing_order_item_costs(uuid, jsonb, boolean) from public, anon;
grant execute on function public.get_completed_order_item_costs(uuid) to authenticated;
grant execute on function public.record_missing_order_item_costs(uuid, jsonb, boolean) to authenticated;

notify pgrst, 'reload schema';
