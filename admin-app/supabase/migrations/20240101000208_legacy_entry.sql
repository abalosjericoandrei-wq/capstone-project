create function public.legacy_sale(e public.legacy_entries, cutoff date, finished timestamptz)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  d jsonb := e.details;
  line jsonb;
  total integer := 0;
  discount integer := 0;
  qty integer;
  price integer;
  reduction integer;
  cost integer;
  method text := d->>'method';
  agent uuid := nullif(d->>'staff','')::uuid;
  deposit integer := public.legacy_money(d->>'deposit');
  paid integer := public.legacy_money(d->>'paid');
  event_at timestamptz;
  financed integer;
  sale uuid;
begin
  if jsonb_typeof(d->'items') is distinct from 'array' or jsonb_array_length(d->'items') not between 1 and 99
    or d->>'status' not in ('completed','cancelled') then raise exception 'Invalid sale.'; end if;
  if agent is not null and not exists (
    select 1 from public.users u join public.roles r on r.id=u.role_id
    where u.id=agent and r.scope='staff' and (u.branch_id=e.branch_id or u.branch_id is null)
  ) then raise exception 'Invalid sales agent.'; end if;
  for line in select value from jsonb_array_elements(d->'items') loop
    qty := (line->>'quantity')::integer;
    price := public.legacy_money(line->>'price');
    reduction := public.legacy_money(line->>'discount');
    if qty not between 1 and 99 or reduction > price or length(line->>'serial') > 500 then
      raise exception 'Invalid quantity, serial or discount.';
    end if;
    total := total + (price-reduction)*qty;
    discount := discount + reduction*qty;
  end loop;
  if (deposit>0 and coalesce(d->>'depositMethod','') not in ('cash','other')) or deposit+paid > total or (deposit>0 and method <> 'home_credit')
    or (finished is null and deposit+paid>0) then raise exception 'Invalid collections for this sale.'; end if;

  insert into public.orders(legacy_id,order_number,order_source,customer_id,customer_name,contact_number,
    fulfillment,branch_id,branch_name,address_line1,barangay,city,province,delivery_zone_name,payment_method,payment_provider,status,total_minor,
    discount_total_minor,balance_due_minor,sales_agent_id,created_at,completed_at,fulfillment_status)
  values(e.id,'HIST-'||e.reference,'walk_in',nullif(d->>'customer','')::uuid,d->>'name',d->>'phone',
    d->>'mode',e.branch_id,(select name from public.branches where id=e.branch_id),nullif(d->>'address',''),
    nullif(d->>'barangay',''),nullif(d->>'city',''),nullif(d->>'province',''),
    case when d->>'mode'='delivery' then d->>'city' end,
    method,nullif(d->>'provider',''),d->>'status',total,discount,
    case when finished is null then 0 else total-paid-deposit end,agent,e.business_at,finished,
    case when finished is null then 'unfulfilled' else 'fulfilled' end)
  returning id into sale;

  for line in select value from jsonb_array_elements(d->'items') loop
    qty := (line->>'quantity')::integer;
    price := public.legacy_money(line->>'price');
    reduction := public.legacy_money(line->>'discount');
    cost := case when nullif(line->>'cost','') is not null then public.legacy_money(line->>'cost') end;
    insert into public.order_items(legacy_id,order_id,variant_id,product_name,product_type,variant_name,
      sku,quantity,regular_unit_price_minor,discount_unit_minor,unit_price_minor,unit_cost_minor,cost_total_minor)
    select e.id,sale,v.id,p.name,p.product_type,v.name,v.sku,qty,price,reduction,price-reduction,cost,cost::bigint*qty
    from public.product_variants v join public.products p on p.id=v.product_id
    where v.id=(line->>'variant')::uuid;
    if not found then raise exception 'Unknown product variant.'; end if;
  end loop;
  if deposit>0 then
    event_at := public.legacy_time(d->>'depositDate',cutoff);
    if event_at < e.business_at or event_at > finished then raise exception 'Invalid down payment date.'; end if;
    insert into public.order_payment_transactions(order_id,transaction_type,payment_method,amount_minor,
      is_downpayment,created_at,recorded_by,source_event)
    values(sale,'collection',d->>'depositMethod',deposit,true,event_at,auth.uid(),'legacy_deposit');
  end if;
  financed := total-deposit;
  if method='home_credit' and finished is not null and financed>0 then
    event_at := public.legacy_time(d->>'financeDate',cutoff);
    if event_at < e.business_at then raise exception 'Invalid financing date.'; end if;
    insert into public.order_payment_transactions(order_id,transaction_type,payment_method,amount_minor,
      created_at,recorded_by,source_event)
    values(sale,'financing',method,financed,event_at,auth.uid(),'legacy_financing');
  end if;
  if paid>0 then
    event_at := public.legacy_time(d->>'paidDate',cutoff);
    if event_at < e.business_at or (method='home_credit' and event_at < public.legacy_time(d->>'financeDate',cutoff))
      then raise exception 'Invalid collection date.'; end if;
    insert into public.order_payment_transactions(order_id,transaction_type,payment_method,payment_provider,
      amount_minor,created_at,recorded_by,source_event)
    values(sale,'collection',method,nullif(d->>'provider',''),paid,event_at,auth.uid(),'legacy_collection');
  end if;
end;
$$;
revoke all on function public.legacy_sale(public.legacy_entries,date,timestamptz) from public,anon,authenticated;

create function public.legacy_service(e public.legacy_entries, finished timestamptz)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  d jsonb := e.details;
  tech uuid := nullif(d->>'staff','')::uuid;
  charge integer := public.legacy_money(d->>'labor') + public.legacy_money(d->>'partsCost');
  outcome text := d->>'outcome';
begin
  if d->>'status' not in ('completed','cancelled','no_show')
     or (d->>'status'<>'completed' and (charge>0 or outcome not in ('no_charge','unknown')))
     or outcome is null or outcome not in ('paid','unpaid','no_charge','warranty_covered','unknown')
     or (outcome in ('no_charge','warranty_covered') and charge<>0)
     or (outcome='paid' and (charge=0 or nullif(d->>'method','') is null))
     or length(d->>'diagnosis')>2000 then raise exception 'Invalid service details.'; end if;
  if tech is not null and not exists (
    select 1 from public.service_appointment_technician_options(e.branch_id) t where t.id=tech
  ) then raise exception 'Invalid branch technician.'; end if;
  insert into public.service_appointments(legacy_id,appointment_number,customer_id,customer_name,contact_number,
    branch_id,branch_name,service_mode,address_line1,barangay,city,province,service_type,bike_make,bike_model,bike_serial_number,issue_description,
    preferred_start_at,scheduled_at,status,assigned_technician_id,final_total_minor,created_by,created_at,
    work_summary,parts_replaced,work_completed_at,work_completed_by,payment_outcome,payment_method,paid_amount_minor)
  values(e.id,'HIST-'||e.reference,nullif(d->>'customer','')::uuid,d->>'name',d->>'phone',
    e.branch_id,(select name from public.branches where id=e.branch_id),d->>'mode',
    case when d->>'mode'='home_service' then d->>'address' end,
    nullif(d->>'barangay',''),nullif(d->>'city',''),nullif(d->>'province',''),d->>'serviceType',
    d->>'make',d->>'model',nullif(d->>'serial',''),d->>'issue',e.business_at,e.business_at,d->>'status',
    tech,charge,auth.uid(),e.business_at,nullif(d->>'work',''),nullif(d->>'parts',''),finished,
    case when finished is not null then tech end,
    case when outcome in ('paid','no_charge','warranty_covered') then outcome end,
    case when outcome='paid' then d->>'method' end,
    case when outcome='paid' then charge when outcome<>'unknown' then 0 end);
end;
$$;
revoke all on function public.legacy_service(public.legacy_entries,timestamptz) from public,anon,authenticated;

create function public.save_legacy_entry(d jsonb) returns uuid language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  cutoff_day date;
  e public.legacy_entries;
  finished timestamptz;
  branch uuid := (d->>'branch')::uuid;
  offline uuid := nullif(d->>'offline','')::uuid;
  customer uuid := nullif(d->>'customer','')::uuid;
begin
  perform public.legacy_admin();
  if pg_column_size(d)>200000 then raise exception 'Record too large.'; end if;
  select cutoff into cutoff_day from public.legacy_settings for share;
  if cutoff_day is null then raise exception 'Historical entry is disabled.'; end if;
  if public.current_user_can_access_branch(branch) is not true
    or coalesce(length(trim(d->>'name')),0) not between 2 and 100
    or coalesce(d->>'phone','') !~ '^[+0-9][0-9 ()-]{6,19}$'
    or length(d->>'address')>200 or length(d->>'notes')>2000
    or d->>'confirmed' is distinct from 'yes' then raise exception 'Check the branch and customer details.'; end if;
  if customer is not null and not exists(select 1 from public.users u join public.roles r on r.id=u.role_id
    where u.id=customer and r.scope='customer') then raise exception 'Invalid customer.'; end if;

  if d ? 'id' then
    select * into e from public.legacy_entries where id=(d->>'id')::uuid and branch_id=branch
      and revision=(d->>'revision')::integer for update;
    if not found then raise exception 'Record changed. Refresh and retry.'; end if;
    perform set_config('njet.import_id',e.id::text,true);
    update public.legacy_entries set revision=revision+1,details=details || jsonb_build_object(
      'name',d->>'name','phone',d->>'phone','address',d->>'address','notes',d->>'notes')
    where id=e.id;
    if e.kind='order' then
      update public.orders set customer_name=d->>'name',contact_number=d->>'phone',address_line1=nullif(d->>'address','')
        where legacy_id=e.id;
    else
      update public.service_appointments set customer_name=d->>'name',contact_number=d->>'phone',
        address_line1=case when service_mode='home_service' then d->>'address' end where legacy_id=e.id;
    end if;
  else
    if (d->>'kind'='order' and (
      exists(select 1 from public.orders where lower(order_number)=lower(btrim(d->>'reference')))
      or exists(select 1 from public.order_invoices where lower(invoice_no)=lower(btrim(d->>'reference')))
    )) or (d->>'kind'='service' and exists (
      select 1 from public.service_appointments where lower(appointment_number)=lower(btrim(d->>'reference'))
    )) then raise exception 'Original reference already exists.'; end if;
    if offline is not null and not exists (
      select 1 from public.legacy_entries where offline_customer_id=offline and public.current_user_can_access_branch(branch_id)
    ) then raise exception 'Unknown historical customer.'; end if;
    if customer is null then offline := coalesce(offline,gen_random_uuid()); else offline := null; end if;
    insert into public.legacy_entries(kind,reference,branch_id,business_at,encoded_by,details,offline_customer_id)
      values(d->>'kind',btrim(d->>'reference'),branch,public.legacy_time(d->>'date',cutoff_day),auth.uid(),d,offline)
      returning * into e;
    perform set_config('njet.import_id',e.id::text,true);
    if d->>'status'='completed' then
      finished := public.legacy_time(d->>'finished',cutoff_day);
      if finished<e.business_at then raise exception 'Completion precedes original date.'; end if;
    end if;
    if e.kind='order' then perform public.legacy_sale(e,cutoff_day,finished);
    else perform public.legacy_service(e,finished); end if;
  end if;
  perform set_config('njet.import_id','',true);
  return e.id;
end;
$$;
revoke all on function public.save_legacy_entry(jsonb) from public,anon;
grant execute on function public.save_legacy_entry(jsonb) to authenticated;
