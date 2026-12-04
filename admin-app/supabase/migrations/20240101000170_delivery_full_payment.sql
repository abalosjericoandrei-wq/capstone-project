do $migration$
declare
  body text := pg_get_functiondef(
    'public.create_checkout_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,uuid,text,text,text,text,boolean,boolean,jsonb,jsonb,text,uuid,text)'::regprocedure
  );
  anchor text := '  perform set_config(''app.checkout_payment_timing'',';
begin
  if strpos(body, anchor) = 0 then
    raise exception 'Could not update the checkout payment rules.';
  end if;
  execute replace(body, anchor, $guard$
  if p_fulfillment = 'delivery' and p_payment_method = 'online'
    and p_payment_timing is distinct from 'full' then
    raise exception 'Online payment for delivery orders must be paid in full.';
  end if;

$guard$ || anchor);
end;
$migration$;
