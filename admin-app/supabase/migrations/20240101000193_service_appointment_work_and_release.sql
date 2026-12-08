begin;

alter table public.service_appointments
  add column work_summary text check (char_length(btrim(work_summary)) between 3 and 2000),
  add column parts_replaced text check (char_length(parts_replaced) <= 1000),
  add column work_completed_at timestamptz,
  add column work_completed_by uuid references public.users(id) on delete set null,
  add column payment_outcome text check (payment_outcome in ('paid', 'warranty_covered', 'no_charge')),
  add column payment_method text check (payment_method in ('cash', 'online', 'home_credit', 'other')),
  add column payment_reference text check (char_length(payment_reference) <= 120),
  add column paid_amount_minor integer check (paid_amount_minor >= 0),
  add column released_at timestamptz,
  add column released_by uuid references public.users(id) on delete set null;

create function public.guard_service_appointment_completion()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.status, 'requested') not in ('requested', 'confirmed')
      or num_nonnulls(new.work_summary, new.parts_replaced, new.work_completed_at, new.work_completed_by,
        new.payment_outcome, new.payment_method, new.payment_reference, new.paid_amount_minor,
        new.released_at, new.released_by) > 0 then
      raise exception 'Complete service and release after booking the appointment.';
    end if;
    return new;
  end if;

  if old.status in ('ready_for_pickup', 'completed', 'cancelled', 'no_show')
    and new.assigned_technician_id is distinct from old.assigned_technician_id then
    raise exception 'The technician assignment is locked after work ends.';
  end if;
  if old.status = 'in_service' and new.status in ('ready_for_pickup', 'completed') then
    if new.status = 'completed' and old.service_mode = 'branch_visit' then
      raise exception 'Mark the branch visit ready for pickup before releasing it.';
    end if;
    if auth.uid() is distinct from old.assigned_technician_id or auth.uid() is null
      or new.assigned_technician_id is distinct from old.assigned_technician_id
      or not coalesce(public.current_user_has_permission('service_appointments.work'), false)
      or not coalesce(public.current_user_can_access_branch(old.branch_id), false) then
      raise exception 'Only the assigned technician can finish service.';
    end if;
    new.work_summary := nullif(regexp_replace(new.work_summary, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    new.parts_replaced := nullif(regexp_replace(new.parts_replaced, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    if new.work_summary is null or char_length(new.work_summary) not between 3 and 2000 then
      raise exception 'Enter a work summary between 3 and 2,000 characters.';
    end if;
    new.work_completed_at := now();
    new.work_completed_by := auth.uid();
  elsif row(new.work_summary, new.parts_replaced, new.work_completed_at, new.work_completed_by)
    is distinct from row(old.work_summary, old.parts_replaced, old.work_completed_at, old.work_completed_by)
    and not (new.work_completed_by is null and old.work_completed_by is not null
      and not exists (select 1 from public.users where id = old.work_completed_by)
      and row(new.work_summary, new.parts_replaced, new.work_completed_at)
        is not distinct from row(old.work_summary, old.parts_replaced, old.work_completed_at)) then
    raise exception 'Work reports are recorded when the assigned technician finishes service.';
  end if;

  if old.status = 'ready_for_pickup' and new.status = 'completed' then
    if auth.uid() is null or not coalesce(public.current_user_has_permission('service_appointments.manage'), false)
      or not coalesce(public.current_user_can_access_branch(old.branch_id), false) then
      raise exception 'Only authorized branch staff can settle and release this appointment.';
    end if;
    if new.payment_outcome is null or new.final_total_minor is null then
      raise exception 'Record the final total and settlement outcome before release.';
    end if;
    new.payment_reference := nullif(btrim(new.payment_reference), '');
    if new.payment_outcome = 'paid' then
      if new.payment_method is null or new.final_total_minor <= 0
        or new.paid_amount_minor is distinct from new.final_total_minor then
        raise exception 'Enter a positive final total and payment method for a paid release.';
      end if;
    elsif new.final_total_minor <> 0 or new.paid_amount_minor is distinct from 0
      or new.payment_method is not null or new.payment_reference is not null then
      raise exception 'A warranty-covered or no-charge release must have a zero total and no payment details.';
    end if;
    new.released_at := now();
    new.released_by := auth.uid();
  elsif row(new.payment_outcome, new.payment_method, new.payment_reference, new.paid_amount_minor, new.released_at, new.released_by)
    is distinct from row(old.payment_outcome, old.payment_method, old.payment_reference, old.paid_amount_minor, old.released_at, old.released_by)
    and not (new.released_by is null and old.released_by is not null
      and not exists (select 1 from public.users where id = old.released_by)
      and row(new.payment_outcome, new.payment_method, new.payment_reference, new.paid_amount_minor, new.released_at)
        is not distinct from row(old.payment_outcome, old.payment_method, old.payment_reference, old.paid_amount_minor, old.released_at)) then
    raise exception 'Settlement fields are recorded during pickup release.';
  end if;

  if old.status in ('completed', 'cancelled', 'no_show')
    and row(new.scheduled_at, new.estimate_minor, new.final_total_minor)
      is distinct from row(old.scheduled_at, old.estimate_minor, old.final_total_minor) then
    raise exception 'Closed appointment details are read-only.';
  end if;
  return new;
end;
$$;

create trigger service_appointments_completion_guard
  before insert or update on public.service_appointments
  for each row execute function public.guard_service_appointment_completion();
revoke all on function public.guard_service_appointment_completion() from public, anon, authenticated;

drop function public.set_assigned_service_appointment_status(uuid, text);
create function public.set_assigned_service_appointment_status(
  p_appointment_id uuid, p_status text, p_work_summary text default null, p_parts_replaced text default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  if not coalesce(public.current_user_has_permission('service_appointments.work'), false)
    or p_status is null or p_status not in ('in_service', 'ready_for_pickup', 'completed', 'no_show') then
    raise exception 'You do not have permission to set this appointment status.';
  end if;
  select status into v_status from public.service_appointments
    where id = p_appointment_id and assigned_technician_id = auth.uid()
      and public.current_user_can_access_branch(branch_id) for update;
  if not found then raise exception 'This appointment is not assigned to you or is unavailable.'; end if;
  if v_status = p_status then return false; end if;
  if p_status = 'completed' and v_status <> 'in_service' then
    raise exception 'Sales or cashier staff must release pickup jobs.';
  end if;
  update public.service_appointments set status = p_status,
    work_summary = case when v_status = 'in_service' then p_work_summary else work_summary end,
    parts_replaced = case when v_status = 'in_service' then p_parts_replaced else parts_replaced end
  where id = p_appointment_id;
  return true;
end;
$$;
revoke all on function public.set_assigned_service_appointment_status(uuid, text, text, text) from public, anon;
grant execute on function public.set_assigned_service_appointment_status(uuid, text, text, text) to authenticated;

create function public.preview_staff_service_warranty(p_appointment_id uuid)
returns table (
  serial text, model text, order_number text, handover_on date, deadline date, timing text
)
language sql stable security definer set search_path = '' as $$
  with booking as (
    select a.customer_id, a.bike_serial_number, a.created_at, c.unit_id
    from public.service_appointments a
    left join public.service_warranty_cases c on c.appointment_id = a.id
    where a.id = p_appointment_id and auth.uid() is not null
      and public.current_user_has_permission('service_appointments.manage')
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
revoke all on function public.preview_staff_service_warranty(uuid) from public, anon;
grant execute on function public.preview_staff_service_warranty(uuid) to authenticated;

create or replace function public.start_service_warranty_review(p_appointment_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
  v_submitted_at timestamptz;
begin
  if auth.uid() is null or not public.current_user_has_permission('service_appointments.manage') then
    raise exception 'You do not have permission to start warranty reviews.';
  end if;

  select a.status, a.created_at into v_status, v_submitted_at
  from public.service_appointments a
  where a.id = p_appointment_id and public.current_user_can_access_branch(a.branch_id)
  for update;
  if not found then raise exception 'Choose an appointment from an accessible branch.'; end if;

  if exists (select 1 from public.service_warranty_cases c where c.appointment_id = p_appointment_id) then
    return p_appointment_id;
  end if;
  if v_status not in ('requested', 'in_service', 'ready_for_pickup', 'completed') then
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
  if auth.uid() is null or not public.current_user_has_permission('service_appointments.manage') then
    raise exception 'You do not have permission to review warranty assessments.';
  end if;
  if p_decision is null or p_decision not in ('covered_repair', 'replacement_approved', 'paid_repair', 'further_review')
    or p_note is null or char_length(btrim(p_note)) not between 1 and 1500 then
    raise exception 'Choose a decision and explain the outcome.';
  end if;

  update public.service_warranty_cases c
  set decision = p_decision, decision_note = btrim(p_note), decided_at = now(), decided_by = auth.uid()
  from public.service_appointments a
  where c.appointment_id = p_appointment_id and a.id = c.appointment_id
    and public.current_user_can_access_branch(a.branch_id) and a.status in ('requested', 'in_service', 'ready_for_pickup', 'completed')
    and c.replacement_serial is null and (p_decision <> 'replacement_approved' or exists (
      select 1 from public.ebike_units e where e.id = c.unit_id and e.status = 'sold'
    ));
  if not found then raise exception 'The appointment is not eligible for that decision.'; end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
