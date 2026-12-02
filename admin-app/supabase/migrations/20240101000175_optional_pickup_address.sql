begin;

do $migration$
declare
  body text := pg_get_functiondef(
    'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
  );
  address_constraint text;
  address_guard text := $guard$if p_fulfillment = 'delivery' or p_payment_method = 'home_credit' then$guard$;
begin
  if strpos(body, address_guard) = 0 then
    raise exception 'Could not locate the storefront checkout address requirement.';
  end if;
  select conname into strict address_constraint
  from pg_constraint
  where conrelid = 'public.orders'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%address_line1%'
    and pg_get_constraintdef(oid) like '%payment_method = ''home_credit''%'
    and pg_get_constraintdef(oid) like '%fulfillment%';
  execute format('alter table public.orders drop constraint %I', address_constraint);
  alter table public.orders add constraint orders_address_requirements_check check (
    (fulfillment = 'pickup' and (order_source = 'walk_in' or (
      address_line1 is null and barangay is null and city is null and province is null and postal_code is null
    )))
    or (
      nullif(trim(address_line1), '') is not null
      and nullif(trim(barangay), '') is not null
      and nullif(trim(city), '') is not null
      and nullif(trim(province), '') is not null
    )
  );

  execute replace(body, address_guard, $guard$if p_fulfillment = 'delivery' then$guard$);
end;
$migration$;

notify pgrst, 'reload schema';
commit;
