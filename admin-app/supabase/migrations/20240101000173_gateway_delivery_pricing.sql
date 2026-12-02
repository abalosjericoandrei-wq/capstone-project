begin;

create table public.delivery_gateways (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger delivery_gateways_updated_at before update on public.delivery_gateways
  for each row execute function public.handle_updated_at();

-- Starter pins are approximate. Confirm the exact road crossing before activation.
insert into public.delivery_gateways (name, latitude, longitude, is_active) values
  ('Zapote–Bacoor Bridge (Aguinaldo Hwy / Alabang–Zapote)', 14.4709, 120.9687, false),
  ('Daang Hari–Muntinlupa Border', 14.3978, 121.0126, false),
  ('Carmona–Biñan National Hwy Border', 14.3227, 121.0732, false),
  ('Tagaytay–Batangas Border', 14.0775, 120.8615, false);

create table public.delivery_pricing (
  id integer primary key default 1 check (id = 1),
  cavite_ebike_fee_minor integer not null default 0 check (cavite_ebike_fee_minor >= 0),
  cavite_parts_fee_minor integer not null default 0 check (cavite_parts_fee_minor >= 0),
  outside_ebike_base_fee_minor integer not null default 50000 check (outside_ebike_base_fee_minor >= 0),
  outside_ebike_per_km_minor integer not null default 3500 check (outside_ebike_per_km_minor >= 0),
  outside_parts_base_fee_minor integer not null default 15000 check (outside_parts_base_fee_minor >= 0),
  outside_parts_per_km_minor integer not null default 1500 check (outside_parts_per_km_minor >= 0)
);
insert into public.delivery_pricing default values;

alter table public.delivery_gateways enable row level security;
alter table public.delivery_pricing enable row level security;
grant select, insert, update on public.delivery_gateways to authenticated;
grant select, update on public.delivery_pricing to authenticated;
create policy delivery_gateways_read on public.delivery_gateways for select to authenticated
  using (public.current_user_has_permission('delivery_zones.read') or public.current_user_has_permission('delivery_zones.manage'));
create policy delivery_gateways_manage on public.delivery_gateways for all to authenticated
  using (public.current_user_has_permission('delivery_zones.manage'))
  with check (public.current_user_has_permission('delivery_zones.manage'));
create policy delivery_pricing_read on public.delivery_pricing for select to authenticated
  using (public.current_user_has_permission('delivery_zones.read') or public.current_user_has_permission('delivery_zones.manage'));
create policy delivery_pricing_manage on public.delivery_pricing for update to authenticated
  using (public.current_user_has_permission('delivery_zones.manage'))
  with check (public.current_user_has_permission('delivery_zones.manage'));

create table public.delivery_quotes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  address jsonb not null,
  has_ebike boolean not null,
  fee_minor integer not null check (fee_minor >= 0),
  gateway_name text,
  distance_km double precision,
  latitude double precision,
  longitude double precision,
  estimated boolean not null default false
);
alter table public.delivery_quotes enable row level security;
revoke all on public.delivery_quotes from public, anon, authenticated;
grant select, insert, delete on public.delivery_quotes to service_role;
create index delivery_quotes_expiry_idx on public.delivery_quotes (expires_at);

alter table public.orders
  add column delivery_gateway_name text,
  add column delivery_distance_km double precision,
  add column delivery_latitude double precision,
  add column delivery_longitude double precision,
  add column delivery_distance_estimated boolean not null default false;

-- Legacy deliveries retain their zone, while quoted deliveries carry a delivery area label.
alter table public.orders
  drop constraint orders_check,
  add constraint orders_fulfillment_destination_check check (
    (fulfillment = 'pickup' and branch_id is not null and delivery_zone_id is null)
    or (fulfillment = 'delivery' and (delivery_zone_id is not null or delivery_zone_name is not null))
  );

-- Keep the checkout RPC signature and idempotency intact. Its delivery UUID now identifies a server quote.
do $migration$
declare
  body text := replace(pg_get_functiondef(
    'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
  ), chr(13), '');
  -- Some deployments go straight from flat zones to gateway quotes.
  lookup_pattern text := $pattern$\mselect\s+(case\s+when\s+v_ebike\s+then\s+z\.fee_minor\s+else\s+z\.parts_delivery_fee_minor\s+end|z\.fee_minor)\s*,\s*z\.name\s+into\s+v_delivery_fee\s*,\s*v_zone_name\s+from\s+public\.delivery_zones\s+z\s+where\s+z\.id\s*=\s*p_delivery_zone_id\s+and\s+z\.active\s*;$pattern$;
  columns_pattern text := $pattern$\mdelivery_zone_id\s*,\s*delivery_zone_name\s*,$pattern$;
  values_pattern text := $pattern$\mv_branch_name\s*,\s*p_delivery_zone_id\s*,\s*v_zone_name\s*,$pattern$;
  declaration_pattern text := $pattern$\mv_zone_name\s+text\s*;$pattern$;
begin
  if body !~* lookup_pattern then
    raise exception 'Could not install gateway pricing: create_commerce_order has an unrecognized delivery fee lookup.';
  end if;
  if body !~* columns_pattern or body !~* values_pattern or body !~* declaration_pattern then
    raise exception 'Could not install gateway pricing: create_commerce_order has an unrecognized order insert or declaration.';
  end if;
  body := regexp_replace(body, declaration_pattern, 'v_zone_name text; v_quote public.delivery_quotes%rowtype;', 'i');
  body := replace(body, 'Choose a delivery zone.', 'Confirm your delivery quote before placing the order.');
  body := regexp_replace(body, lookup_pattern, $lookup$select q.* into v_quote from public.delivery_quotes q
    where q.id = p_delivery_zone_id and q.customer_id = v_user_id
      and q.has_ebike = v_ebike and q.expires_at > now()
      and q.address = jsonb_build_array(trim(p_address_line1), trim(p_province), trim(p_city), trim(p_barangay), coalesce(trim(p_postal_code), ''));
    if found then
      v_delivery_fee := v_quote.fee_minor;
      v_zone_name := case when v_quote.gateway_name is null then 'Cavite' else 'Outside Cavite' end;
    end if;$lookup$, 'i');
  body := replace(body, 'The selected delivery zone is no longer available.', 'Your delivery quote expired or the delivery details changed. Get a new quote.');
  body := regexp_replace(body, columns_pattern,
    'delivery_zone_id, delivery_zone_name, delivery_gateway_name, delivery_distance_km, delivery_latitude, delivery_longitude, delivery_distance_estimated,', 'i');
  body := regexp_replace(body, values_pattern,
    'v_branch_name, null, v_zone_name, v_quote.gateway_name, v_quote.distance_km, v_quote.latitude, v_quote.longitude, coalesce(v_quote.estimated, false),', 'i');
  execute body;
end;
$migration$;

notify pgrst, 'reload schema';
commit;
