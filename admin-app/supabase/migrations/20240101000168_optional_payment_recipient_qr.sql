alter table public.payment_recipients
  add column instructions text check (char_length(instructions) <= 500),
  alter column payment_qr_path drop not null;

-- Existing account_details values are retained as entered.

drop function if exists public.customer_order_payment_details(uuid);
create function public.customer_order_payment_details(p_order_id uuid)
returns table (
  order_id uuid,
  order_number text,
  payment_method text,
  status text,
  total_minor integer,
  payment_due_minor integer,
  payment_expires_at timestamptz,
  payment_provider text,
  payment_reference text,
  payment_method_name text,
  recipient_name text,
  account_details text,
  instructions text,
  payment_qr_path text,
  has_payment_proof boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.current_user_has_permission('storefront.access') then
    raise exception 'Sign in to view this order.';
  end if;
  return query
  select
    o.id, o.order_number, o.payment_method, o.status, o.total_minor,
    case when o.payment_method = 'home_credit'
      then o.home_credit_downpayment_due_minor
      else o.online_due_minor
    end,
    o.payment_expires_at, o.payment_provider, o.payment_reference,
    r.payment_method_name, r.recipient_name, r.account_details, r.instructions, r.payment_qr_path,
    exists (
      select 1 from public.order_documents d
      where d.order_id = o.id and d.kind = 'payment_proof'
    )
  from public.orders o
  join public.payment_recipients r on r.id = o.payment_recipient_id
  where o.id = p_order_id
    and o.customer_id = auth.uid()
    and (
      o.payment_method = 'online'
      or (
        o.payment_method = 'home_credit'
        and o.home_credit_downpayment_due_minor > 0
      )
    );
end;
$$;

revoke all on function public.customer_order_payment_details(uuid)
  from public, anon;
grant execute on function public.customer_order_payment_details(uuid)
  to authenticated;
