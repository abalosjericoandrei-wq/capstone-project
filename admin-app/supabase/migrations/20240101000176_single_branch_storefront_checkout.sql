begin;

do $migration$
declare
  body text := pg_get_functiondef(
    'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
  );
  pickup_guard text := $guard$  if p_fulfillment = 'pickup' then$guard$;
  delivery_stock text := 'where b.active and not exists (';
begin
  if strpos(body, pickup_guard) = 0 or strpos(body, delivery_stock) = 0
    or strpos(body, 'v_branch_id uuid;') = 0 then
    raise exception 'Could not safely install single-branch checkout.';
  end if;

  body := replace(body, 'v_branch_id uuid;', 'v_branch_id uuid; v_cart_branch_id uuid;');
  body := replace(body, pickup_guard, $validation$
  select i.branch_id into v_cart_branch_id
  from jsonb_to_recordset(p_items) as i(branch_id uuid) limit 1;
  if v_cart_branch_id is null or exists (
    select 1 from jsonb_to_recordset(p_items) as i(branch_id uuid)
    where i.branch_id is distinct from v_cart_branch_id
  ) then
    raise exception 'Your cart can only contain items from one branch.';
  end if;
  if p_fulfillment = 'pickup' and p_branch_id is distinct from v_cart_branch_id then
    raise exception 'Pickup must use the same branch as your cart.';
  end if;

  if p_fulfillment = 'pickup' then$validation$);
  body := replace(body, delivery_stock, 'where b.id = v_cart_branch_id and b.active and not exists (');
  body := replace(body, $guard$if p_fulfillment = 'delivery' then$guard$,
    $guard$if p_fulfillment in ('delivery', 'pickup') then$guard$);
  execute body;

end;
$migration$;

notify pgrst, 'reload schema';
commit;
