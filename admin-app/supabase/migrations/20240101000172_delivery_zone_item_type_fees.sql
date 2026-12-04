begin;

alter table public.delivery_zones
  add column parts_delivery_fee_minor integer check (parts_delivery_fee_minor >= 0);

update public.delivery_zones set parts_delivery_fee_minor = fee_minor;

alter table public.delivery_zones
  alter column parts_delivery_fee_minor set default 0,
  alter column parts_delivery_fee_minor set not null;

-- Update only the fee lookup in the existing order creation function.
do $migration$
declare
  body text := pg_get_functiondef(
    'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
  );
  fee_lookup text := 'select z.fee_minor, z.name into v_delivery_fee, v_zone_name';
begin
  if strpos(body, fee_lookup) = 0 then
    raise exception 'Could not safely update the checkout delivery fee lookup.';
  end if;
  execute replace(body, fee_lookup,
    'select case when v_ebike then z.fee_minor else z.parts_delivery_fee_minor end, z.name into v_delivery_fee, v_zone_name');
end;
$migration$;

commit;
