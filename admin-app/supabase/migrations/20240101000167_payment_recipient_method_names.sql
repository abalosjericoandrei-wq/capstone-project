alter table public.payment_recipients
  add column payment_method_name text;

update public.payment_recipients
set payment_method_name = case provider
  when 'gcash' then 'GCash'
  when 'bank_transfer' then 'Bank transfer'
  when 'card' then 'Card'
end;

alter table public.payment_recipients
  alter column payment_method_name set not null,
  add constraint payment_recipients_method_name_check
    check (char_length(payment_method_name) between 1 and 120
      and payment_method_name = btrim(payment_method_name));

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
    r.payment_method_name, r.recipient_name, r.account_details, r.payment_qr_path,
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
