begin;

create or replace function public.validate_service_appointment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_technician_branch uuid;
  v_technician_scope text;
  v_technician_full_access boolean;
begin
  if tg_op = 'UPDATE' then
    if new.appointment_number is distinct from old.appointment_number
      or (
        new.customer_id is distinct from old.customer_id
        and not (
          new.customer_id is null
          and not exists (select 1 from public.users where id = old.customer_id)
        )
      )
      or new.customer_name is distinct from old.customer_name
      or new.contact_number is distinct from old.contact_number
      or new.branch_id is distinct from old.branch_id
      or new.branch_name is distinct from old.branch_name
      or new.service_mode is distinct from old.service_mode
      or new.service_type is distinct from old.service_type
      or new.bike_make is distinct from old.bike_make
      or new.bike_model is distinct from old.bike_model
      or new.bike_serial_number is distinct from old.bike_serial_number
      or new.issue_description is distinct from old.issue_description
      or new.address_line1 is distinct from old.address_line1
      or new.barangay is distinct from old.barangay
      or new.city is distinct from old.city
      or new.province is distinct from old.province
      or new.postal_code is distinct from old.postal_code
      or new.preferred_start_at is distinct from old.preferred_start_at
      or new.created_by is distinct from old.created_by then
      raise exception 'Customer and service details cannot be changed after booking.';
    end if;
    new.updated_by := auth.uid();
  end if;

  if tg_op = 'INSERT' and new.status <> 'requested'
    and new.scheduled_at <= now() then
    raise exception 'Choose a future scheduled time.';
  end if;
  if tg_op = 'UPDATE' and new.scheduled_at is distinct from old.scheduled_at
    and new.status not in ('completed', 'cancelled', 'no_show')
    and new.scheduled_at <= now() then
    raise exception 'Choose a future scheduled time.';
  end if;

  if new.assigned_technician_id is not null then
    select u.branch_id, r.scope, r.is_full_access
    into v_technician_branch, v_technician_scope, v_technician_full_access
    from public.users u join public.roles r on r.id = u.role_id
    where u.id = new.assigned_technician_id;
    if not found or v_technician_scope <> 'staff'
      or v_technician_branch is distinct from new.branch_id
      or (not v_technician_full_access and not exists (
        select 1 from public.role_permissions rp
        where rp.role_id = (select role_id from public.users where id = new.assigned_technician_id)
          and rp.permission_key = 'service_appointments.work'
      )) then
      raise exception 'Choose a technician assigned to this branch.';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (
      (old.status = 'requested' and new.status in ('confirmed', 'cancelled'))
      or (old.status = 'confirmed' and new.status in ('in_service', 'cancelled', 'no_show'))
      or (old.status = 'in_service' and new.status = 'ready_for_pickup')
      or (old.status = 'ready_for_pickup' and new.status = 'completed')
    ) then
      raise exception 'This appointment status cannot be changed that way.';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.guard_service_appointment_completion()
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
  if old.status = 'in_service' and new.status = 'completed' then
    raise exception 'Mark this appointment ready for pickup before settling and releasing it.';
  end if;

  if old.status = 'in_service' and new.status = 'ready_for_pickup' then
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

create or replace function public.set_assigned_service_appointment_status(
  p_appointment_id uuid, p_status text, p_work_summary text default null, p_parts_replaced text default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  if not coalesce(public.current_user_has_permission('service_appointments.work'), false)
    or p_status is null or p_status not in ('in_service', 'ready_for_pickup', 'no_show') then
    raise exception 'You do not have permission to set this appointment status.';
  end if;
  select status into v_status from public.service_appointments
    where id = p_appointment_id and assigned_technician_id = auth.uid()
      and public.current_user_can_access_branch(branch_id) for update;
  if not found then raise exception 'This appointment is not assigned to you or is unavailable.'; end if;
  if v_status = p_status then return false; end if;
  if p_status = 'ready_for_pickup' and v_status <> 'in_service' then
    raise exception 'Start service before marking this appointment ready for pickup.';
  end if;
  update public.service_appointments set status = p_status,
    work_summary = case when v_status = 'in_service' then p_work_summary else work_summary end,
    parts_replaced = case when v_status = 'in_service' then p_parts_replaced else parts_replaced end
  where id = p_appointment_id;
  return true;
end;
$$;

create or replace function public.enforce_service_appointment_warranty_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'in_service' and new.status = 'ready_for_pickup' then
    if public.service_appointment_requires_warranty_decision(old.id) then
      raise exception 'Record a warranty decision before finishing this service appointment.';
    end if;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
commit;
