alter table public.orders
  add column transaction_at timestamptz generated always as (
    coalesce(completed_at, cancelled_at, updated_at, created_at)
  ) stored;

create index orders_transaction_at_idx
  on public.orders (transaction_at desc, created_at desc, id desc);
