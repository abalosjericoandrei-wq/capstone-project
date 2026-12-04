begin;

alter table public.orders add column processing_started_at timestamptz;

create index orders_active_processing_fifo_idx
  on public.orders ((processing_started_at is not null), created_at, id)
  where status in ('awaiting_payment', 'awaiting_confirmation');

create function public.start_order_processing(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to start processing orders.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not coalesce(public.current_user_can_access_branch(v_order.branch_id), false)
    or v_order.status not in ('awaiting_payment', 'awaiting_confirmation')
    or (v_order.status = 'awaiting_payment' and v_order.payment_expires_at <= now()) then
    raise exception 'This order is unavailable for processing.';
  end if;
  if v_order.processing_started_at is null then
    update public.orders set processing_started_at = now() where id = p_order_id;
  end if;
end;
$$;

-- Keep customer payment and replacement uploads on their existing lifecycle.
create function public.guard_pending_order_processing()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
begin
  if tg_table_name = 'orders' then
    if (new.status = 'confirmed' and new.status is distinct from old.status)
      or (new.phone_verification_status = 'manual_verified'
        and new.phone_verification_status is distinct from old.phone_verification_status) then
      v_order := old;
    else
      return new;
    end if;
  elsif tg_table_name = 'order_documents' then
    if new.object_path is distinct from old.object_path
      or new.verification_status is not distinct from old.verification_status then
      return new;
    end if;
    select * into v_order from public.orders where id = new.order_id for update;
  else
    -- Automated ledger entries, such as checkout collections, have a source event.
    if new.source_event is not null then return new; end if;
    select * into v_order from public.orders where id = new.order_id for update;
  end if;

  if v_order.order_source = 'online' and v_order.processing_started_at is null
    and v_order.status in ('awaiting_payment', 'awaiting_confirmation') then
    raise exception 'Start processing this order before taking this action.';
  end if;
  return new;
end;
$$;

create trigger orders_guard_pending_processing
  before update of status, phone_verification_status on public.orders
  for each row execute function public.guard_pending_order_processing();
create trigger order_documents_guard_pending_processing
  before update of verification_status on public.order_documents
  for each row execute function public.guard_pending_order_processing();
create trigger order_payments_guard_pending_processing
  before insert on public.order_payment_transactions
  for each row execute function public.guard_pending_order_processing();

revoke all on function public.start_order_processing(uuid), public.guard_pending_order_processing()
  from public, anon, authenticated;
grant execute on function public.start_order_processing(uuid) to authenticated;
create function public.order_remaining_collection_minor(p_order_id uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select greatest(o.total_minor - coalesce(sum(case t.transaction_type
    when 'collection' then t.amount_minor when 'refund' then -t.amount_minor else 0 end), 0), 0)
  from public.orders o
  left join public.order_payment_transactions t on t.order_id = o.id
  where o.id = p_order_id
    and (public.current_user_has_permission('orders.read') or public.current_user_has_permission('orders.manage'))
  group by o.id, o.total_minor;
$$;
revoke all on function public.order_remaining_collection_minor(uuid) from public, anon;
grant execute on function public.order_remaining_collection_minor(uuid) to authenticated;
notify pgrst, 'reload schema';

commit;
