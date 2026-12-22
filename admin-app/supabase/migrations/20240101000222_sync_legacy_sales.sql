begin;

-- The older manual handover RPC cannot substitute an arbitrary date or wheel
-- count for a historical order. Ordinary releases keep their existing guards.
create function public.check_legacy_handover() returns trigger
language plpgsql security definer set search_path='' as $$
declare sale public.orders;
begin
  select * into sale from public.orders where id=new.order_id;
  if sale.legacy_id is null then return new; end if;
  if current_setting('njet.import_id',true) is distinct from sale.legacy_id::text
    or not exists(select from public.legacy_unit_rows(sale) u
      join public.ebike_units b on b.order_item_id=u.item_id
      where b.id=new.unit_id and u.wheels=new.wheel_count and u.handed=new.handover_on
      and upper(u.serial)=upper(b.serial_number) and upper(u.motor)=upper(b.motor_number)) then
    raise exception 'Use audited historical corrections for this handover.';
  end if;
  return new;
end;
$$;
revoke all on function public.check_legacy_handover() from public,anon,authenticated;
create trigger check_legacy_handover before insert on public.ebike_warranty_handovers
  for each row execute function public.check_legacy_handover();

-- Keep the financial import, Home Credit agreement and optimistic revision checks intact.
alter function public.save_legacy_entry(jsonb) rename to save_legacy_entry_core;
revoke all on function public.save_legacy_entry_core(jsonb) from public,anon,authenticated;

create function public.save_legacy_entry(d jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  entry_id uuid;
  entry public.legacy_entries;
  sale public.orders;
  lines jsonb;
  line jsonb;
  corrected jsonb;
  pair jsonb;
  prior jsonb;
  idx int;
  n int;
  u record;
  bike public.ebike_units;
  handover public.ebike_warranty_handovers;
  invoice text;
  seen_serials text[]:='{}';
  seen_motors text[]:='{}';
begin
  entry_id:=public.save_legacy_entry_core(d);
  select * into strict entry from public.legacy_entries where id=entry_id for update;
  if entry.kind<>'order' or entry.details->>'status'<>'completed' then return entry_id; end if;
  select * into strict sale from public.orders where legacy_id=entry_id and status='completed'
    and branch_id=entry.branch_id for update;
  if d ? 'id' and not (d ? 'items' or d ? 'receipt') then return entry_id; end if;
  lines:=entry.details->'items';
  if jsonb_typeof(d->'items') is distinct from 'array' or jsonb_array_length(d->'items')<>jsonb_array_length(lines)
    or pg_column_size(d)>200000 then raise exception 'Check original order items.'; end if;
  for idx in 0..jsonb_array_length(lines)-1 loop
    line:=lines->idx;
    corrected:=d->'items'->idx;
    if corrected->>'variant' is distinct from line->>'variant'
      or corrected->>'quantity' is distinct from line->>'quantity' then
      raise exception 'Historical items cannot be changed.';
    end if;
    if not (corrected ? 'units') then continue; end if;
    if jsonb_typeof(corrected->'units') is distinct from 'array'
      or jsonb_array_length(corrected->'units')<>(line->>'quantity')::int
      or not exists(select from public.order_items i where i.order_id=sale.id and i.variant_id=(line->>'variant')::uuid
        and i.product_type='ebike' and i.quantity=(line->>'quantity')::int) then
      raise exception 'Enter one identification group per e-bike.';
    end if;
    for n in 0..jsonb_array_length(corrected->'units')-1 loop
      pair:=corrected->'units'->n;
      prior:=line->'units'->n;
      if jsonb_typeof(pair)<>'object' or exists(select from jsonb_each(pair) where
        key not in ('serial','motor','handover') or jsonb_typeof(value)<>'string')
        or coalesce(pair->>'handover','') !~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$' then
        raise exception 'Invalid historical unit.';
      end if;
      if d ? 'id' and nullif(btrim(prior->>'serial'),'') is not null and nullif(btrim(prior->>'motor'),'') is not null
        and (prior->>'serial' is distinct from pair->>'serial' or prior->>'motor' is distinct from pair->>'motor') then
        raise exception 'Verified identifiers cannot be reassigned. Review the original record.';
      end if;
    end loop;
    lines:=jsonb_set(lines,array[idx::text,'units'],corrected->'units');
  end loop;
  if d ? 'id' then
    -- Only append verified identity fields. Never copy prices or payments from a correction.
    update public.legacy_entries set details=details||jsonb_build_object('items',lines,
      'receipt',coalesce(details->'receipt'='true'::jsonb,false) or coalesce(d->'receipt'='true'::jsonb,false))
      where id=entry_id returning * into entry;
  end if;

  if entry.details->'receipt'='true'::jsonb then
    select invoice_no into invoice from public.order_invoices where order_id=sale.id for update;
    if found and invoice<>entry.reference then raise exception 'Existing invoice differs from the original receipt. Review both records.'; end if;
    if invoice is null then
      insert into public.order_invoices(order_id,invoice_no) values(sale.id,entry.reference);
    end if;
  end if;

  perform set_config('njet.import_id',entry_id::text,true);
  for u in select * from public.legacy_unit_rows(sale) loop
    if u.serial !~ '^[A-Za-z0-9._/-]{1,100}$' or u.motor !~ '^[A-Za-z0-9._/-]{1,100}$' then
      raise exception 'Check serial and motor numbers. Use letters, digits, periods, underscores, slashes or hyphens.';
    end if;
    if u.handed is not null and (u.handed<(entry.business_at at time zone 'Asia/Manila')::date
      or u.handed>(now() at time zone 'Asia/Manila')::date) then raise exception 'Check the original handover date.'; end if;
    if upper(u.serial)=any(seen_serials) or upper(u.motor)=any(seen_motors) then
      raise exception 'Duplicate serial or motor number.';
    end if;
    seen_serials:=array_append(seen_serials,upper(u.serial));
    seen_motors:=array_append(seen_motors,upper(u.motor));
    select * into bike from public.ebike_units b where upper(b.serial_number)=upper(u.serial)
      or upper(b.motor_number)=upper(u.motor) for update;
    if found and (bike.status<>'sold' or bike.order_item_id is distinct from u.item_id
      or bike.variant_id<>u.variant_id or bike.branch_id<>sale.branch_id or bike.transfer_id is not null
      or upper(bike.serial_number) is distinct from upper(u.serial)
      or (u.motor is not null and upper(bike.motor_number) is distinct from upper(u.motor))) then
      raise exception 'Serial or motor number conflicts with an existing physical unit.';
    end if;
    if u.serial is null or u.motor is null then continue; end if;
    if bike.id is null then
      if (select count(*) from public.ebike_units where order_item_id=u.item_id)>=
         (select quantity from public.order_items where id=u.item_id) then raise exception 'Review existing item assignments.'; end if;
      insert into public.ebike_units(variant_id,branch_id,serial_number,motor_number,status,order_item_id)
        values(u.variant_id,sale.branch_id,u.serial,u.motor,'sold',u.item_id) returning * into bike;
    end if;
    select * into handover from public.ebike_warranty_handovers where unit_id=bike.id for update;
    if found then
      if handover.order_id<>sale.id or handover.handover_on is distinct from u.handed
        or upper(handover.original_serial)<>upper(u.serial) then raise exception 'Existing handover conflicts with this correction.'; end if;
    elsif u.handed is not null and u.wheels is not null then
      insert into public.ebike_warranty_handovers(unit_id,order_id,original_serial,handover_on,wheel_count,recorded_by)
      values(bike.id,sale.id,bike.serial_number,u.handed,u.wheels,auth.uid());
    end if;
  end loop;
  perform set_config('njet.import_id','',true);
  return entry_id;
end;
$$;
revoke all on function public.save_legacy_entry(jsonb) from public,anon;
grant execute on function public.save_legacy_entry(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
