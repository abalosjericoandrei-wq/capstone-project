begin;

-- Keep the legacy timestamp and RPC for existing clients. Staff actions no longer depend on either.
drop trigger orders_guard_pending_processing on public.orders;
drop trigger order_documents_guard_pending_processing on public.order_documents;
drop trigger order_payments_guard_pending_processing on public.order_payment_transactions;
drop function public.guard_pending_order_processing();
drop index public.orders_active_processing_fifo_idx;

create or replace function public.complete_commerce_order_with_home_credit(
  p_order_id uuid,
  p_home_credit_acc_no text,
  p_downpayment_minor integer,
  p_terms_months integer,
  p_monthly_payment_minor integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null
    or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to complete orders.';
  end if;
  select * into v_order from public.orders
  where id = p_order_id
  for update;
  if not found or v_order.status <> 'confirmed'
    or v_order.payment_method <> 'home_credit' then
    raise exception 'Only confirmed Home Credit orders can be completed here.';
  end if;
  if not coalesce(public.current_user_can_access_branch(v_order.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;

  perform set_config('app.home_credit_account_no', coalesce(p_home_credit_acc_no, ''), true);
  perform set_config('app.home_credit_downpayment_minor', coalesce(p_downpayment_minor::text, ''), true);
  perform set_config('app.home_credit_terms_months', coalesce(p_terms_months::text, ''), true);
  perform set_config('app.home_credit_monthly_payment_minor', coalesce(p_monthly_payment_minor::text, ''), true);
  perform public.complete_commerce_order(p_order_id);
end;
$$;

-- A released walk-in reservation can also return to awaiting confirmation.
create or replace function public.list_order_physical_units(p_order_ids uuid[], p_include_available boolean)
returns table (id uuid, order_item_id uuid, serial_number text, motor_number text, assigned boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, i.id, u.serial_number, u.motor_number, u.order_item_id is not null
  from public.orders o
  join public.order_items i on i.order_id = o.id and i.product_type = 'ebike'
  join public.ebike_units u on (
    (u.order_item_id = i.id and o.status in ('confirmed', 'completed'))
    or (
      p_include_available and (o.status = 'awaiting_confirmation'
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

notify pgrst, 'reload schema';

commit;
