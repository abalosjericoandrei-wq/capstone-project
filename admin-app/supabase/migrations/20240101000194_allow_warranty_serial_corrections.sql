begin;

drop function public.link_service_warranty_unit(uuid, text);
create function public.link_service_warranty_unit(p_appointment_id uuid, p_serial text, p_allow_override boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_unit_id uuid;
  v_order_id uuid;
  v_serial text;
  v_current_unit_id uuid;
begin
  if auth.uid() is null or not public.current_user_has_permission('service_appointments.manage') then
    raise exception 'You do not have permission to verify warranty bikes.';
  end if;
  perform 1 from public.service_appointments a
  where a.id = p_appointment_id and public.current_user_can_access_branch(a.branch_id)
    and a.status in ('requested', 'in_service', 'ready_for_pickup', 'completed') for update;
  if not found then raise exception 'Choose an eligible appointment from an accessible branch.'; end if;

  select c.unit_id into v_current_unit_id from public.service_warranty_cases c
  where c.appointment_id = p_appointment_id and c.replacement_serial is null for update;
  if not found then raise exception 'The warranty assessment is missing or the replacement is complete.'; end if;

  select bike.unit_id, bike.order_id, bike.serial_number into strict v_unit_id, v_order_id, v_serial
  from public.service_appointments a
  cross join lateral (
    select e.id as unit_id, o.id as order_id, e.serial_number
    from public.orders o join public.order_items i on i.order_id = o.id
    join public.ebike_units e on e.order_item_id = i.id
    where o.customer_id = a.customer_id and o.status = 'completed'
      and i.product_type = 'ebike' and e.status = 'sold'
      and lower(btrim(e.serial_number)) = lower(btrim(p_serial))
    union all
    select r.unit_id, r.order_id, r.serial_number
    from public.completed_warranty_replacement_units r where r.customer_id = a.customer_id
      and lower(btrim(r.serial_number)) = lower(btrim(p_serial))
  ) bike
  where a.id = p_appointment_id and public.current_user_can_access_branch(a.branch_id);
  if v_current_unit_id = v_unit_id then return; end if;
  if v_current_unit_id is not null and not coalesce(p_allow_override, false) then
    raise exception 'A different bike was already verified. Refresh the assessment before deciding.';
  end if;
  if exists (select 1 from public.service_warranty_exchanges where appointment_id = p_appointment_id) then
    raise exception 'The verified serial is locked after a warranty exchange begins.';
  end if;
  update public.service_warranty_cases
  set unit_id = v_unit_id, original_order_id = v_order_id, original_serial = v_serial,
      decision = case when v_current_unit_id is null then decision else 'under_review' end,
      decision_note = case when v_current_unit_id is null then decision_note end,
      decided_at = case when v_current_unit_id is null then decided_at end,
      decided_by = case when v_current_unit_id is null then decided_by end
  where appointment_id = p_appointment_id;
exception when no_data_found or too_many_rows then
  raise exception 'The serial must match one completed purchase for this customer.';
end;
$$;

revoke all on function public.link_service_warranty_unit(uuid, text, boolean) from public, anon;
grant execute on function public.link_service_warranty_unit(uuid, text, boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
