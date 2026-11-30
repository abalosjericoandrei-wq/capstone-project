begin;

alter table public.orders add column cancellation_reason text;
alter table public.service_appointments
  add column cancellation_reason text,
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references public.users(id) on delete set null;

create function public.validated_cancellation_reason(p_reason text)
returns text language plpgsql set search_path = public, pg_temp as $$
begin
  p_reason := regexp_replace(p_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  if p_reason is null or char_length(p_reason) not between 3 and 1500 then
    raise exception 'Enter a cancellation reason between 3 and 1500 characters.';
  end if;
  return p_reason;
end;
$$;

create function public.record_appointment_cancellation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status = 'cancelled' and old.status is distinct from new.status then
    new.cancellation_reason := public.validated_cancellation_reason(new.cancellation_reason);
    new.cancelled_at := now();
    new.cancelled_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger service_appointment_record_cancellation
  before update of status on public.service_appointments
  for each row execute function public.record_appointment_cancellation();

drop function public.cancel_commerce_order(uuid);

create or replace function public.cancel_commerce_order(p_order_id uuid, p_reason text)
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
    raise exception 'You are not allowed to cancel orders.';
  end if;
  p_reason := public.validated_cancellation_reason(p_reason);
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.status not in ('awaiting_payment', 'awaiting_confirmation', 'confirmed') then
    raise exception 'This order can no longer be cancelled.';
  end if;
  if not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if v_order.status = 'confirmed' then
    if exists (
      select 1
      from public.order_items item
      left join public.branch_inventory stock
        on stock.branch_id = v_order.branch_id and stock.variant_id = item.variant_id
      where item.order_id = p_order_id and stock.stock is null
    ) then
      raise exception 'Inventory records are missing; the order was not cancelled.';
    end if;
    perform 1
    from public.branch_inventory stock
    join public.order_items item on item.variant_id = stock.variant_id
    where item.order_id = p_order_id and stock.branch_id = v_order.branch_id
    order by stock.variant_id
    for update of stock;
    for v_item in
      select id, quantity from public.order_items
      where order_id = p_order_id and product_type = 'ebike'
    loop
      update public.ebike_units
      set status = 'in_stock', order_item_id = null
      where order_item_id = v_item.id and status = 'sold';
      get diagnostics v_updated = row_count;
      if v_updated <> v_item.quantity then
        raise exception 'Sold e-bike unit records are incomplete; the order was not cancelled.';
      end if;
    end loop;
    perform set_config('njet.inventory_type', 'order_cancelled', true);
    perform set_config('njet.inventory_reference', p_order_id::text, true);
    update public.branch_inventory stock
    set stock = stock.stock + item.quantity
    from public.order_items item
    where item.order_id = p_order_id
      and stock.branch_id = v_order.branch_id
      and stock.variant_id = item.variant_id;
  end if;
  update public.orders
  set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(), cancellation_reason = p_reason
  where id = p_order_id;
end;
$$;

revoke all on function public.cancel_commerce_order(uuid, text) from public, anon;
grant execute on function public.cancel_commerce_order(uuid, text) to authenticated;

create or replace function public.review_service_appointment_cancellation(
  p_request_id uuid,
  p_decision text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_appointment_id uuid;
  v_appointment_status text;
begin
  if auth.uid() is null
    or not public.current_user_has_permission('service_appointments.manage') then
    raise exception 'You do not have permission to review cancellation requests.';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject for this cancellation request.';
  end if;

  select r.appointment_id
  into v_appointment_id
  from public.service_appointment_cancellation_requests r
  join public.service_appointments a on a.id = r.appointment_id
  where r.id = p_request_id
    and r.status = 'pending'
    and public.current_user_can_access_branch(a.branch_id);
  if not found then
    raise exception 'This request is no longer pending or is outside your branch access.';
  end if;

  select a.status
  into v_appointment_status
  from public.service_appointments a
  where a.id = v_appointment_id
    and public.current_user_can_access_branch(a.branch_id)
  for update;
  if not found then
    raise exception 'This request is outside your branch access.';
  end if;

  perform 1
  from public.service_appointment_cancellation_requests r
  where r.id = p_request_id
    and r.appointment_id = v_appointment_id
    and r.status = 'pending'
  for update;
  if not found then
    raise exception 'This request is no longer pending.';
  end if;

  if p_decision = 'approve' then
    if v_appointment_status not in ('requested', 'confirmed') then
      raise exception 'This appointment is no longer eligible for cancellation.';
    end if;
    update public.service_appointment_cancellation_requests
    set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_request_id;
    update public.service_appointments
    set status = 'cancelled', updated_by = auth.uid(),
        cancellation_reason = (select reason from public.service_appointment_cancellation_requests where id = p_request_id)
    where id = v_appointment_id;
  else
    update public.service_appointment_cancellation_requests
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_request_id;
  end if;
end;
$$;

drop function public.customer_service_appointment_detail(uuid);
create function public.customer_service_appointment_detail(p_appointment_id uuid)
returns table (
  id uuid, appointment_number text, branch_name text, service_mode text,
  service_type text, bike_make text, bike_model text, issue_description text,
  address_line1 text, barangay text, city text, province text,
  preferred_start_at timestamptz, scheduled_at timestamptz, status text,
  estimate_minor integer, final_total_minor integer, created_at timestamptz,
  bike_serial_number text, cancellation_reason text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.id, a.appointment_number, a.branch_name, a.service_mode, a.service_type,
    a.bike_make, a.bike_model, a.issue_description, a.address_line1, a.barangay,
    a.city, a.province, a.preferred_start_at, a.scheduled_at, a.status,
    a.estimate_minor, a.final_total_minor, a.created_at, a.bike_serial_number, a.cancellation_reason
  from public.service_appointments a
  where a.id = p_appointment_id
    and a.customer_id = auth.uid()
    and public.current_user_has_permission('storefront.access');
$$;

revoke all on function public.customer_service_appointment_detail(uuid) from public, anon;
grant execute on function public.customer_service_appointment_detail(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
