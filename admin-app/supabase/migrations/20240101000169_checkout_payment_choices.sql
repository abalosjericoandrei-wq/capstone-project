alter table public.orders
  add column pickup_card_payment_name text
  check (pickup_card_payment_name is null or (
    order_source = 'online' and fulfillment = 'pickup' and payment_method = 'cash'
      and online_due_minor = 0 and reservation_due_minor = 0
  ));

-- Preserve the existing stock, identity-document and checkout rules.
do $migration$
declare
  body text := replace(pg_get_functiondef(
    'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
  ), chr(13), '');
  cash_guard text := 'if p_payment_method = ''cash'' and p_fulfillment = ''pickup'' and exists (';
  reservation_sum text := 'p.product_type = ''ebike'' and p_fulfillment = ''pickup''';
  payment_anchor text := 'if p_payment_method = ''online'' and v_ebike';
  payment_case text := 'when v_ebike and p_fulfillment = ''pickup'' then v_reservation';
  rules text := $rules$
  if p_payment_method = 'home_credit' and not v_ebike then
    raise exception 'Home Credit is available for e-bike orders only.';
  end if;
  if current_setting('app.checkout_payment_timing', true) in ('full', 'store_card') then
    v_reservation := 0;
  elsif current_setting('app.checkout_payment_timing', true) = 'reservation' and v_reservation = 0 then
    raise exception 'This order has no reservation fee. Choose Pay in full.';
  end if;
  $rules$;
begin
  if strpos(body, cash_guard) = 0 or strpos(body, reservation_sum) = 0
    or strpos(body, payment_anchor) = 0 or strpos(body, payment_case) = 0 then
    raise exception 'Could not safely update checkout payment calculations.';
  end if;
  body := replace(body, cash_guard,
    'if p_payment_method = ''cash'' and p_fulfillment = ''pickup'' and coalesce(current_setting(''app.checkout_payment_timing'', true), '''') <> ''store_card'' and exists (');
  body := replace(body, reservation_sum, reservation_sum ||
    ' or (p.product_type = ''ebike'' and p_payment_method = ''online'' and current_setting(''app.checkout_payment_timing'', true) = ''reservation'')');
  body := replace(body, payment_anchor, rules || payment_anchor);
  body := replace(body, 'and p_fulfillment = ''pickup'' and v_reservation = 0 then',
    'and p_fulfillment = ''pickup'' and v_reservation = 0 and coalesce(current_setting(''app.checkout_payment_timing'', true), '''') <> ''full'' then');
  body := replace(body, payment_case,
    'when current_setting(''app.checkout_payment_timing'', true) = ''reservation'' then v_reservation
     when current_setting(''app.checkout_payment_timing'', true) = ''full'' then v_total
     ' || payment_case);
  execute body;
end;
$migration$;

create or replace function public.create_commerce_order_with_recipient_unpriced(
  p_customer_name text,
  p_contact_number text,
  p_fulfillment text,
  p_branch_id uuid,
  p_delivery_zone_id uuid,
  p_address_line1 text,
  p_barangay text,
  p_city text,
  p_province text,
  p_postal_code text,
  p_payment_method text,
  p_payment_provider text,
  p_payment_recipient_id uuid,
  p_payment_reference text,
  p_terms_version text,
  p_return_policy_version text,
  p_privacy_version text,
  p_terms_accepted boolean,
  p_privacy_accepted boolean,
  p_items jsonb,
  p_documents jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_terms_version text;
  v_return_policy_version text;
  v_privacy_version text;
begin
  select version into v_terms_version
  from public.storefront_legal_policy_versions
  where slug = 'terms'
  order by id desc
  limit 1;
  select version into v_return_policy_version
  from public.storefront_legal_policy_versions
  where slug = 'return-policy'
  order by id desc
  limit 1;
  select version into v_privacy_version
  from public.storefront_legal_policy_versions
  where slug = 'privacy'
  order by id desc
  limit 1;

  if p_terms_version is distinct from coalesce(v_terms_version, 'NJET-TERMS-2026-1')
    or p_return_policy_version is distinct from coalesce(v_return_policy_version, 'NJET-RETURNS-2026-2')
    or p_privacy_version is distinct from coalesce(v_privacy_version, 'NJET-PRIVACY-2026-1') then
    raise exception 'The policies changed. Refresh checkout and review the current policies before ordering.';
  end if;

  if p_payment_method = 'online' then
    if p_payment_provider not in ('gcash', 'bank_transfer') or not exists (
      select 1 from public.payment_recipients r
      where r.id = p_payment_recipient_id and r.provider = p_payment_provider and r.active
    ) then
      raise exception 'Choose an active online payment account.';
    end if;
  elsif p_payment_provider is not null or p_payment_recipient_id is not null then
    raise exception 'A recipient is only valid when a payment is due online.';
  end if;

  perform set_config(
    'app.payment_recipient_id',
    coalesce(p_payment_recipient_id::text, ''),
    true
  );
  perform set_config(
    'app.payment_provider',
    coalesce(p_payment_provider, ''),
    true
  );
  perform set_config(
    'app.home_credit_downpayment_due_minor',
    '',
    true
  );
  v_order_id := public.create_commerce_order(
    p_customer_name,
    p_contact_number,
    p_fulfillment,
    p_branch_id,
    p_delivery_zone_id,
    p_address_line1,
    p_barangay,
    p_city,
    p_province,
    p_postal_code,
    p_payment_method,
    case when p_payment_method = 'home_credit' then null else p_payment_provider end,
    p_payment_reference,
    'NJET-TERMS-DRAFT-1',
    'NJET-PRIVACY-DRAFT-1',
    p_terms_accepted,
    p_privacy_accepted,
    p_items,
    p_documents
  );
  update public.orders
  set terms_version = p_terms_version,
      return_policy_version = p_return_policy_version,
      privacy_version = p_privacy_version
  where id = v_order_id;
  perform set_config('app.payment_recipient_id', '', true);
  perform set_config('app.payment_provider', '', true);
  perform set_config('app.home_credit_downpayment_due_minor', '', true);
  return v_order_id;
end;
$$;

create function public.create_checkout_order(
  p_customer_name text,
  p_contact_number text,
  p_fulfillment text,
  p_branch_id uuid,
  p_delivery_zone_id uuid,
  p_address_line1 text,
  p_barangay text,
  p_city text,
  p_province text,
  p_postal_code text,
  p_payment_method text,
  p_payment_provider text,
  p_payment_recipient_id uuid,
  p_payment_reference text,
  p_terms_version text,
  p_return_policy_version text,
  p_privacy_version text,
  p_terms_accepted boolean,
  p_privacy_accepted boolean,
  p_items jsonb,
  p_documents jsonb,
  p_coupon_code text,
  p_submission_id uuid,
  p_payment_timing text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_customer_id uuid := auth.uid();
  v_order_id uuid;
  v_pickup_card_name text;
begin
  if v_customer_id is null or not public.current_user_has_permission('storefront.access') then
    raise exception 'You do not have permission to place customer orders.';
  end if;
  if p_submission_id is null then
    raise exception 'A checkout submission ID is required.';
  end if;

  -- Serialize concurrent submissions by this customer and key until commit.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('checkout:' || v_customer_id::text || ':' || p_submission_id::text, 0)
  );
  select order_id into v_order_id
    from public.checkout_submissions
    where customer_id = v_customer_id and submission_id = p_submission_id;
  if found then
    return v_order_id;
  end if;

  if p_payment_method = 'store_card' then
    if p_fulfillment is distinct from 'pickup' or p_payment_timing is not null
      or p_payment_provider is distinct from 'card' then
      raise exception 'Card payment is available at store pickup only.';
    end if;
    select payment_method_name into v_pickup_card_name
    from public.payment_recipients
    where id = p_payment_recipient_id and provider = 'card' and active
    for share;
    if not found then
      raise exception 'Choose an active card payment account.';
    end if;
  elsif p_payment_method = 'online' then
    if p_payment_timing is null or p_payment_timing not in ('reservation', 'full') then
      raise exception 'Choose when to pay online.';
    end if;
  elsif p_payment_timing is not null then
    raise exception 'Online payment timing requires an online payment account.';
  end if;

  perform set_config('app.checkout_payment_timing',
    case when v_pickup_card_name is not null then 'store_card' else coalesce(p_payment_timing, '') end, true);

  v_order_id := public.create_commerce_order_with_discount(
    p_customer_name, p_contact_number, p_fulfillment, p_branch_id,
    p_delivery_zone_id, p_address_line1, p_barangay, p_city, p_province,
    p_postal_code,
    case when v_pickup_card_name is not null then 'cash' else p_payment_method end,
    case when v_pickup_card_name is null then p_payment_provider end,
    case when v_pickup_card_name is null then p_payment_recipient_id end,
    p_payment_reference, p_terms_version, p_return_policy_version, p_privacy_version,
    p_terms_accepted, p_privacy_accepted, p_items, p_documents, p_coupon_code
  );
  perform set_config('app.checkout_payment_timing', '', true);
  if v_pickup_card_name is not null then
    update public.orders set pickup_card_payment_name = v_pickup_card_name where id = v_order_id;
  end if;

  insert into public.checkout_submissions (customer_id, submission_id, order_id)
    values (v_customer_id, p_submission_id, v_order_id);
  return v_order_id;
end;
$$;

revoke all on function public.create_checkout_order(
  text, text, text, uuid, uuid, text, text, text, text, text, text, text,
  uuid, text, text, text, text, boolean, boolean, jsonb, jsonb, text, uuid, text
) from public, anon, authenticated;
grant execute on function public.create_checkout_order(
  text, text, text, uuid, uuid, text, text, text, text, text, text, text,
  uuid, text, text, text, text, boolean, boolean, jsonb, jsonb, text, uuid, text
) to authenticated;

notify pgrst, 'reload schema';
