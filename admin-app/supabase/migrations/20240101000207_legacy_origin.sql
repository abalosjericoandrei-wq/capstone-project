-- Set cutoff to the first Manila business date managed by the live system.
create table public.legacy_settings (
  singleton boolean primary key default true check (singleton),
  cutoff date
);
insert into public.legacy_settings default values;
create table public.legacy_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('order','service')),
  reference text not null check (length(reference) between 1 and 80),
  branch_id uuid not null references public.branches,
  business_at timestamptz not null,
  encoded_at timestamptz not null default now(),
  encoded_by uuid not null references public.users,
  offline_customer_id uuid,
  revision integer not null default 1,
  details jsonb not null
);
create unique index legacy_reference on public.legacy_entries(kind, lower(reference));
create index legacy_dates on public.legacy_entries(kind, business_at desc, id);
alter table public.legacy_settings enable row level security;
alter table public.legacy_entries enable row level security;
revoke all on public.legacy_settings, public.legacy_entries from public, anon, authenticated;
create trigger legacy_audit after insert or update on public.legacy_entries
  for each row execute function public.log_audit_event();

alter table public.orders add column legacy_id uuid unique references public.legacy_entries;
alter table public.order_items add column legacy_id uuid references public.legacy_entries;
alter table public.service_appointments add column legacy_id uuid unique references public.legacy_entries;

-- Direct client writes cannot opt out of booking guards, including by changing an existing row.
create policy normal_service_writes on public.service_appointments as restrictive
  for insert to authenticated with check (legacy_id is null);
create policy normal_service_updates on public.service_appointments as restrictive
  for update to authenticated using (legacy_id is null) with check (legacy_id is null);

-- Only the owner-executed import routine may mark rows. Normal RPCs cannot
-- repurpose an imported record or transition it through live operations.
create function public.protect_legacy_marker() returns trigger language plpgsql
set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.legacy_id is distinct from new.legacy_id then
    raise exception 'Historical origin cannot be changed.';
  end if;
  if new.legacy_id is not null then
    if current_user in ('authenticated','anon') or
       (tg_op = 'INSERT' and current_setting('njet.import_id', true) is distinct from new.legacy_id::text) then
      raise exception 'Use historical data entry.';
    end if;
    if tg_op = 'UPDATE' and tg_table_name <> 'order_items' then
      if current_setting('njet.import_id', true) is distinct from new.legacy_id::text
        or (to_jsonb(new)->>'status') is distinct from (to_jsonb(old)->>'status') then
        raise exception 'Use historical corrections.';
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger legacy_guard before insert or update on public.orders
  for each row execute function public.protect_legacy_marker();
create trigger legacy_guard before insert or update on public.order_items
  for each row execute function public.protect_legacy_marker();
create trigger legacy_guard before insert or update on public.service_appointments
  for each row execute function public.protect_legacy_marker();

-- Preserve each installed trigger's events, timing and function.
do $$
declare
  t record;
begin
  for t in select tgname, tgrelid::regclass as relation, pg_get_triggerdef(oid) as ddl
    from pg_trigger where tgrelid in ('public.orders'::regclass,'public.order_items'::regclass,
      'public.service_appointments'::regclass)
    and tgname in ('orders_attribute_walk_in_sales_agent','orders_require_payment_recipient',
      'orders_set_online_payment_state','orders_enforce_storefront_phone_verification',
      'orders_notify_admins_needing_action','order_item_ebike_stock_guard','order_items_snapshot_cost',
      'order_items_initialize_discount_amount','service_appointments_validate',
      'service_appointments_completion_guard','service_appointments_slot_overlap')
  loop
    if t.ddl not like '%FOR EACH ROW EXECUTE %' then raise exception 'Inspect trigger %',t.tgname; end if;
    execute format('drop trigger %I on %s',t.tgname,t.relation);
    execute replace(t.ddl,'FOR EACH ROW EXECUTE ','FOR EACH ROW WHEN (new.legacy_id is null) EXECUTE ');
  end loop;
end;
$$;

-- Retain the original checkout rules for every ordinary order. Imported
-- counter sales can have linked accounts, partial tenders and settled deposits.
do $$
declare c record;
begin
  for c in select conname, pg_get_expr(conbin,conrelid) as expression
    from pg_constraint where conrelid='public.orders'::regclass and conname in (
      'orders_source_customer_terms_check','orders_walk_in_cash_tender_check','orders_payment_amounts_check')
  loop
    execute format('alter table public.orders drop constraint %I',c.conname);
    execute format('alter table public.orders add constraint %I check (legacy_id is not null or (%s))',
      c.conname,c.expression);
  end loop;
end;
$$;

create function public.legacy_admin() returns void language plpgsql security definer
set search_path = '' as $$
begin
  if auth.uid() is null or public.current_user_is_full_access() is not true then
    raise exception 'Full administrator access required.' using errcode='42501';
  end if;
end;
$$;
revoke all on function public.legacy_admin() from public,anon,authenticated;

create function public.legacy_time(value text, cutoff date) returns timestamptz
language plpgsql set search_path = '' as $$
declare t timestamptz;
begin
  if value is null or value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Enter an original Manila date and time.';
  end if;
  t := value::timestamp at time zone 'Asia/Manila';
  if t > now() or value::timestamp::date >= cutoff then raise exception 'Date outside historical period.'; end if;
  return t;
end;
$$;
revoke all on function public.legacy_time(text,date) from public,anon,authenticated;

create function public.legacy_money(value text) returns integer
language plpgsql immutable set search_path = '' as $$
begin
  if value is null or value !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' then raise exception 'Invalid peso amount.'; end if;
  return (value::numeric * 100)::integer;
end;
$$;
revoke all on function public.legacy_money(text) from public,anon,authenticated;

-- Keep normal insert, update and delete broadcasts intact.
drop trigger service_appointments_broadcast_customer_update on public.service_appointments;
create trigger service_appointments_broadcast_customer_update after insert or update on public.service_appointments
  for each row when (new.legacy_id is null) execute function public.broadcast_customer_service_appointment_change();
create trigger service_appointments_broadcast_customer_delete after delete on public.service_appointments
  for each row when (old.legacy_id is null) execute function public.broadcast_customer_service_appointment_change();
drop trigger service_appointments_broadcast_availability on public.service_appointments;
create trigger service_appointments_broadcast_availability after insert or update on public.service_appointments
  for each row when (new.legacy_id is null) execute function public.broadcast_service_availability_change();
create trigger service_appointments_broadcast_availability_delete after delete on public.service_appointments
  for each row when (old.legacy_id is null) execute function public.broadcast_service_availability_change();
