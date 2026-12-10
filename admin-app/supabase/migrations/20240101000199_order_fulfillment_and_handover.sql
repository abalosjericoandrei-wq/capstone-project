begin;

alter table public.orders
  add column fulfillment_status text not null default 'unfulfilled'
    check (fulfillment_status in ('unfulfilled', 'ready_for_pickup', 'out_for_delivery', 'fulfilled')),
  add column ready_for_pickup_at timestamptz,
  add column dispatched_at timestamptz,
  add column dispatched_by uuid references auth.users(id) on delete set null,
  add column delivery_rider_name text,
  add column delivery_tracking_ref text,
  add column handed_over_at timestamptz,
  add column handed_over_by uuid references auth.users(id) on delete set null,
  add column fulfillment_queued_at timestamptz generated always as
    (coalesce(ready_for_pickup_at, dispatched_at, confirmed_at)) stored;

update public.orders set fulfillment_status = 'fulfilled' where status = 'completed';

create index orders_fulfillment_queue_idx on public.orders (fulfillment_queued_at, created_at, id)
  where status = 'confirmed' and fulfillment_status in ('ready_for_pickup', 'out_for_delivery');

create function public.sync_order_fulfillment_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'completed' then
    new.fulfillment_status := 'fulfilled';
  elsif old.status = 'confirmed' and new.status = 'awaiting_confirmation' then
    new.fulfillment_status := 'unfulfilled';
    new.ready_for_pickup_at := null;
    new.dispatched_at := null;
    new.dispatched_by := null;
    new.delivery_rider_name := null;
    new.delivery_tracking_ref := null;
  end if;
  return new;
end;
$$;
create trigger orders_sync_fulfillment_status
  before update of status on public.orders
  for each row when (old.status is distinct from new.status)
  execute function public.sync_order_fulfillment_status();

create function public.lock_confirmed_order_for_fulfillment(p_order_id uuid)
returns public.orders language plpgsql set search_path = '' as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to manage order fulfillment.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if v_order.status <> 'confirmed' then
    raise exception 'Only confirmed orders can be fulfilled.';
  end if;
  return v_order;
end;
$$;

create function public.mark_order_fulfillment(
  p_order_id uuid, p_status text, p_rider_name text default null, p_tracking_ref text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype := public.lock_confirmed_order_for_fulfillment(p_order_id);
begin
  if not coalesce(
    (p_status = 'ready_for_pickup' and v_order.fulfillment = 'pickup')
    or (p_status = 'out_for_delivery' and v_order.fulfillment = 'delivery'), false
  ) then
    raise exception 'Choose a fulfillment step that matches the order method.';
  end if;
  if v_order.fulfillment_status = p_status then return; end if;
  if v_order.fulfillment_status <> 'unfulfilled' then
    raise exception 'This order already has a fulfillment step.';
  end if;
  if char_length(btrim(p_rider_name)) > 120 or char_length(btrim(p_tracking_ref)) > 120 then
    raise exception 'Rider name and tracking reference must be 120 characters or fewer.';
  end if;
  if p_status = 'ready_for_pickup' then
    update public.orders set fulfillment_status = p_status, ready_for_pickup_at = now() where id = p_order_id;
  else
    update public.orders set fulfillment_status = p_status, dispatched_at = now(), dispatched_by = auth.uid(),
      delivery_rider_name = nullif(btrim(p_rider_name), ''), delivery_tracking_ref = nullif(btrim(p_tracking_ref), '')
    where id = p_order_id;
  end if;
end;
$$;

-- Preserve the existing assignment and cost updates behind the fulfillment guard.
alter function public.reassign_order_physical_units(uuid, jsonb) rename to reassign_unfulfilled_order_physical_units;
create function public.reassign_order_physical_units(p_order_id uuid, p_assignments jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype := public.lock_confirmed_order_for_fulfillment(p_order_id);
begin
  if v_order.fulfillment_status <> 'unfulfilled' then
    raise exception 'Assigned units cannot change after the order is ready or dispatched.';
  end if;
  perform public.reassign_unfulfilled_order_physical_units(p_order_id, p_assignments);
end;
$$;

create function public.record_order_release_handovers(
  p_order public.orders, p_handed_over boolean, p_unit_handovers jsonb, p_handover_on date
)
returns timestamptz language plpgsql set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_handover_on date := coalesce(p_handover_on, v_today);
  v_expected integer;
  v_matched integer;
begin
  if not ((p_order.fulfillment = 'pickup' and p_order.fulfillment_status in ('unfulfilled', 'ready_for_pickup'))
    or (p_order.fulfillment = 'delivery' and p_order.fulfillment_status = 'out_for_delivery')) then
    raise exception 'Mark the order out for delivery before completing release.';
  end if;
  if p_handed_over is distinct from true then
    raise exception 'Confirm the physical handover before completing the sale.';
  end if;
  if v_handover_on > v_today or v_handover_on < (p_order.created_at at time zone 'Asia/Manila')::date then
    raise exception 'Enter a handover date between the order date and today.';
  end if;

  select coalesce(sum(quantity), 0) into v_expected
  from public.order_items where order_id = p_order.id and product_type = 'ebike';
  if jsonb_typeof(p_unit_handovers) is distinct from 'array' then
    raise exception 'Provide a wheel count for every assigned E-bike.';
  end if;
  if v_expected > 2970 or jsonb_array_length(p_unit_handovers) <> v_expected then
    raise exception 'Provide a wheel count for every assigned E-bike.';
  end if;

  perform e.id from public.ebike_units e join public.order_items i on i.id = e.order_item_id
  where i.order_id = p_order.id and i.product_type = 'ebike' order by e.id for update of e;

  if exists (
    select 1 from public.order_items i
    where i.order_id = p_order.id and i.product_type = 'ebike'
      and (select count(*) from public.ebike_units e where e.order_item_id = i.id) <> i.quantity
  ) then
    raise exception 'Assigned E-bike units changed. Refresh the order and check the serials.';
  end if;
  select count(distinct e.id) into v_matched
  from jsonb_to_recordset(p_unit_handovers) a(unit_id uuid, wheel_count smallint)
  join public.ebike_units e on e.id = a.unit_id
  join public.order_items i on i.id = e.order_item_id
  where i.order_id = p_order.id and i.product_type = 'ebike'
    and e.status = 'sold' and e.branch_id = p_order.branch_id and e.variant_id = i.variant_id
    and e.transfer_id is null and nullif(btrim(e.serial_number), '') is not null
    and nullif(btrim(e.motor_number), '') is not null and a.wheel_count in (2, 3, 4);
  if v_matched <> v_expected then
    raise exception 'Provide a wheel count for every assigned E-bike.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_unit_handovers) a(unit_id uuid, wheel_count smallint)
    join public.ebike_warranty_handovers h on h.unit_id = a.unit_id
    where h.order_id <> p_order.id or h.handover_on <> v_handover_on or h.wheel_count <> a.wheel_count
  ) then
    raise exception 'An assigned E-bike already has different warranty handover details.';
  end if;

  insert into public.ebike_warranty_handovers(unit_id, order_id, original_serial, handover_on, wheel_count, recorded_by)
  select e.id, p_order.id, e.serial_number, v_handover_on, a.wheel_count, auth.uid()
  from jsonb_to_recordset(p_unit_handovers) a(unit_id uuid, wheel_count smallint)
  join public.ebike_units e on e.id = a.unit_id
  on conflict (unit_id) do nothing;

  return case when v_handover_on = v_today then now()
    else v_handover_on::timestamp at time zone 'Asia/Manila' end;
end;
$$;

create function public.complete_commerce_order_with_payment(
  p_order_id uuid, p_amount_minor integer, p_payment_method text, p_payment_provider text, p_reference text,
  p_handed_over boolean, p_unit_handovers jsonb, p_handover_on date default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype := public.lock_confirmed_order_for_fulfillment(p_order_id);
  v_net_collected bigint;
  v_handed_over_at timestamptz;
begin
  if v_order.payment_method = 'home_credit' then
    raise exception 'This order cannot be completed with a store payment.';
  end if;
  if p_amount_minor is null or p_amount_minor < 0
    or (p_reference is not null and length(p_reference) > 120)
    or (p_amount_minor = 0 and (p_payment_method is not null or p_payment_provider is not null or p_reference is not null))
    or (p_amount_minor > 0 and (
      p_payment_method is null or p_payment_method not in ('cash', 'online', 'other')
      or (p_payment_method = 'online' and (p_payment_provider is null or p_payment_provider not in ('gcash', 'bank_transfer', 'card')))
      or (p_payment_method <> 'online' and p_payment_provider is not null)
    )) then
    raise exception 'Enter valid payment details.';
  end if;

  select coalesce(sum(case transaction_type when 'collection' then amount_minor
    when 'refund' then -amount_minor else 0 end), 0) into v_net_collected
  from public.order_payment_transactions where order_id = p_order_id;
  if p_amount_minor > greatest(v_order.total_minor::bigint - v_net_collected, 0) then
    raise exception 'The collection exceeds the order balance.';
  end if;

  v_handed_over_at := public.record_order_release_handovers(v_order, p_handed_over, p_unit_handovers, p_handover_on);
  if p_amount_minor > 0 then
    insert into public.order_payment_transactions (
      order_id, transaction_type, payment_method, payment_provider, amount_minor, reference, recorded_by
    ) values (
      p_order_id, 'collection', p_payment_method, p_payment_provider, p_amount_minor, nullif(btrim(p_reference), ''), auth.uid()
    );
  end if;

  update public.orders set status = 'completed', completed_at = coalesce(completed_at, now()),
    handed_over_at = v_handed_over_at, handed_over_by = auth.uid()
  where id = p_order_id;
end;
$$;

create function public.complete_commerce_order_with_home_credit(
  p_order_id uuid, p_home_credit_acc_no text, p_downpayment_minor integer, p_terms_months integer, p_monthly_payment_minor integer,
  p_handed_over boolean, p_unit_handovers jsonb, p_handover_on date default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype := public.lock_confirmed_order_for_fulfillment(p_order_id);
  v_handed_over_at timestamptz;
begin
  if v_order.payment_method <> 'home_credit' then
    raise exception 'Only confirmed Home Credit orders can be completed here.';
  end if;

  v_handed_over_at := public.record_order_release_handovers(v_order, p_handed_over, p_unit_handovers, p_handover_on);
  perform set_config('app.home_credit_account_no', coalesce(p_home_credit_acc_no, ''), true);
  perform set_config('app.home_credit_downpayment_minor', coalesce(p_downpayment_minor::text, ''), true);
  perform set_config('app.home_credit_terms_months', coalesce(p_terms_months::text, ''), true);
  perform set_config('app.home_credit_monthly_payment_minor', coalesce(p_monthly_payment_minor::text, ''), true);

  update public.orders set status = 'completed', completed_at = coalesce(completed_at, now()),
    handed_over_at = v_handed_over_at, handed_over_by = auth.uid()
  where id = p_order_id;
end;
$$;

-- Close the old staff entry points so they cannot bypass handover validation.
revoke all on function public.complete_commerce_order_with_payment(uuid, integer, text, text, text),
  public.complete_commerce_order_with_home_credit(uuid, text, integer, integer, integer),
  public.reassign_unfulfilled_order_physical_units(uuid, jsonb),
  public.sync_order_fulfillment_status(), public.lock_confirmed_order_for_fulfillment(uuid),
  public.record_order_release_handovers(public.orders, boolean, jsonb, date)
  from public, anon, authenticated;

revoke all on function public.mark_order_fulfillment(uuid, text, text, text),
  public.reassign_order_physical_units(uuid, jsonb),
  public.complete_commerce_order_with_payment(uuid, integer, text, text, text, boolean, jsonb, date),
  public.complete_commerce_order_with_home_credit(uuid, text, integer, integer, integer, boolean, jsonb, date)
  from public, anon;
grant execute on function public.mark_order_fulfillment(uuid, text, text, text),
  public.reassign_order_physical_units(uuid, jsonb),
  public.complete_commerce_order_with_payment(uuid, integer, text, text, text, boolean, jsonb, date),
  public.complete_commerce_order_with_home_credit(uuid, text, integer, integer, integer, boolean, jsonb, date)
  to authenticated;

notify pgrst, 'reload schema';
commit;
