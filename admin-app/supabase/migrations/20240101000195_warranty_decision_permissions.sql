begin;

create or replace function public.preview_staff_service_warranty(p_appointment_id uuid)
returns table (
  serial text, model text, order_number text, handover_on date, deadline date, timing text
)
language sql stable security definer set search_path = '' as $$
  with booking as (
    select a.customer_id, a.bike_serial_number, a.created_at, c.unit_id
    from public.service_appointments a
    left join public.service_warranty_cases c on c.appointment_id = a.id
    where a.id = p_appointment_id and auth.uid() is not null
      and (public.current_user_has_permission('service_appointments.manage') or (a.assigned_technician_id = auth.uid() and public.current_user_has_permission('service_appointments.work')))
      and public.current_user_can_access_branch(a.branch_id)
  ), purchases as (
    select e.id as unit_id, e.serial_number, i.product_name, o.id as order_id,
      h.handover_on, h.wheel_count
    from booking b
    join public.orders o on o.customer_id = b.customer_id and o.status = 'completed'
    join public.order_items i on i.order_id = o.id and i.product_type = 'ebike'
    join public.ebike_units e on e.order_item_id = i.id and (e.status = 'sold' or e.id = b.unit_id)
    left join public.ebike_warranty_handovers h on h.unit_id = e.id and h.order_id = o.id
    union all
    select r.unit_id, r.serial_number, r.product_name, r.order_id, h.handover_on, h.wheel_count
    from booking b join public.completed_warranty_replacement_units r on r.customer_id = b.customer_id
    left join public.ebike_warranty_handovers h on h.unit_id = r.unit_id and h.order_id = r.order_id
  ), matches as (
    select p.*, b.created_at, count(*) over () as matches
    from purchases p cross join booking b
    where nullif(btrim(p.serial_number), '') is not null and (
      (b.unit_id is not null and p.unit_id = b.unit_id)
      or (b.unit_id is null and (nullif(btrim(b.bike_serial_number), '') is null
        or lower(btrim(p.serial_number)) = lower(btrim(b.bike_serial_number))))
    )
  )
  select m.serial_number, m.product_name, o.order_number, m.handover_on, d.deadline,
    case when d.deadline is null or (m.created_at at time zone 'Asia/Manila')::date < m.handover_on then 'needs_review'
      when (m.created_at at time zone 'Asia/Manila')::date <= d.deadline then 'within_window'
      else 'after_window' end
  from matches m join public.orders o on o.id = m.order_id
  cross join lateral (select public.service_warranty_deadline(m.handover_on, m.wheel_count) as deadline) d
  where m.matches = 1
  union all
  select null, null, null, null, null, 'multiple_matches'
  where exists (select 1 from matches where matches > 1);
$$;

create or replace function public.service_warranty_details(p_appointment_id uuid)
returns table (appointment_id uuid, submitted_at timestamptz, decision text, decision_note text, order_number text,
  original_serial text, handover_on date, wheel_count smallint, deadline date, timing text, replacement_serial text,
  replacement_handover_on date, decided_at timestamptz, approver text, unit_id uuid)
language sql stable security definer set search_path = ''
as $$
  select c.appointment_id, c.submitted_at, c.decision, c.decision_note, o.order_number,
    coalesce(c.original_serial, a.bike_serial_number),
    h.handover_on, h.wheel_count, d.deadline,
    case when d.deadline is null then 'needs_review'
      when (c.submitted_at at time zone 'Asia/Manila')::date < h.handover_on then 'needs_review'
      when (c.submitted_at at time zone 'Asia/Manila')::date <= d.deadline then 'within_window'
      else 'after_window' end,
    c.replacement_serial, c.replacement_handover_on, c.decided_at,
    case when public.current_user_has_permission('service_appointments.manage') then u.full_name end, c.unit_id
  from public.service_warranty_cases c join public.service_appointments a on a.id = c.appointment_id
  left join public.orders o on o.id = c.original_order_id and o.customer_id = a.customer_id
  left join public.ebike_warranty_handovers h on h.unit_id = c.unit_id and h.order_id = o.id
  left join public.users u on u.id = c.decided_by
  cross join lateral (select public.service_warranty_deadline(h.handover_on, h.wheel_count) as deadline) d
  where c.appointment_id = p_appointment_id and (
    (a.customer_id = auth.uid() and public.current_user_has_permission('storefront.access'))
    or ((public.current_user_has_permission('service_appointments.manage') or (a.assigned_technician_id = auth.uid() and public.current_user_has_permission('service_appointments.work'))) and public.current_user_can_access_branch(a.branch_id))
  );
$$;

create or replace function public.start_service_warranty_review(p_appointment_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
  v_submitted_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'You do not have permission to start warranty reviews.';
  end if;

  select a.status, a.created_at into v_status, v_submitted_at
  from public.service_appointments a
  where a.id = p_appointment_id and public.current_user_can_access_branch(a.branch_id)
    and (public.current_user_has_permission('service_appointments.manage') or ((a.assigned_technician_id = auth.uid() and public.current_user_has_permission('service_appointments.work')) and a.status in ('in_service', 'ready_for_pickup')))
  for update;
  if not found then raise exception 'Choose an appointment from an accessible branch.'; end if;

  if exists (select 1 from public.service_warranty_cases c where c.appointment_id = p_appointment_id) then
    return p_appointment_id;
  end if;
  if v_status not in ('requested', 'in_service', 'ready_for_pickup') then
    raise exception 'This appointment status does not allow a warranty review.';
  end if;

  insert into public.service_warranty_cases(appointment_id, submitted_at)
    values (p_appointment_id, v_submitted_at)
    on conflict (appointment_id) do nothing;
  return p_appointment_id;
end;
$$;

create or replace function public.review_service_warranty(p_appointment_id uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'You do not have permission to review warranty assessments.';
  end if;
  if p_decision is null or p_decision not in ('covered_repair', 'replacement_approved', 'paid_repair', 'further_review')
    or p_note is null or char_length(btrim(p_note)) not between 1 and 1500 then
    raise exception 'Choose a decision and explain the outcome.';
  end if;

  perform 1 from public.service_appointments a
  where a.id = p_appointment_id and public.current_user_can_access_branch(a.branch_id)
    and a.status in ('in_service', 'ready_for_pickup') and (public.current_user_has_permission('service_appointments.manage') or (a.assigned_technician_id = auth.uid() and public.current_user_has_permission('service_appointments.work'))) for update;
  if not found then raise exception 'Warranty decisions require an accessible appointment in service or ready for pickup.'; end if;

  update public.service_warranty_cases c
  set decision = p_decision, decision_note = btrim(p_note), decided_at = now(), decided_by = auth.uid()
  from public.service_appointments a
  where c.appointment_id = p_appointment_id and a.id = c.appointment_id
    and public.current_user_can_access_branch(a.branch_id) and a.status in ('in_service', 'ready_for_pickup')
    and c.replacement_serial is null and (p_decision <> 'replacement_approved' or exists (
      select 1 from public.ebike_units e where e.id = c.unit_id and e.status = 'sold'
    ));
  if not found then raise exception 'The appointment is not eligible for that decision.'; end if;
end;
$$;

create or replace function public.link_service_warranty_unit(p_appointment_id uuid, p_serial text, p_allow_override boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_unit_id uuid;
  v_order_id uuid;
  v_serial text;
  v_current_unit_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You do not have permission to verify warranty bikes.';
  end if;
  perform 1 from public.service_appointments a
  where a.id = p_appointment_id and public.current_user_can_access_branch(a.branch_id)
    and a.status in ('requested', 'confirmed', 'in_service', 'ready_for_pickup')
    and (public.current_user_has_permission('service_appointments.manage') or (p_allow_override is false and (a.assigned_technician_id = auth.uid() and public.current_user_has_permission('service_appointments.work')) and a.status in ('in_service', 'ready_for_pickup'))) for update;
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

notify pgrst, 'reload schema';
commit;
