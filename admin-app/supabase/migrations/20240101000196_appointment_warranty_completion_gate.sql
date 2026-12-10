begin;

create function public.service_appointment_requires_warranty_decision(p_appointment_id uuid)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_decision text;
begin
  if not exists (
    select 1 from public.service_appointments a
    where a.id = p_appointment_id and auth.uid() is not null
      and public.current_user_can_access_branch(a.branch_id)
      and (public.current_user_has_permission('service_appointments.manage')
        or (a.assigned_technician_id = auth.uid()
          and public.current_user_has_permission('service_appointments.work')))
  ) then
    raise exception 'This appointment is unavailable or outside your warranty access.';
  end if;

  select c.decision into v_decision from public.service_warranty_cases c
  where c.appointment_id = p_appointment_id;

  if found then
    return v_decision is null or v_decision not in ('covered_repair', 'paid_repair', 'replacement_approved', 'further_review');
  end if;

  return exists (
    select 1 from public.preview_staff_service_warranty(p_appointment_id) as candidate
    where candidate.serial is not null
  );
end;
$$;

revoke all on function public.service_appointment_requires_warranty_decision(uuid) from public, anon;
grant execute on function public.service_appointment_requires_warranty_decision(uuid) to authenticated;

create function public.enforce_service_appointment_warranty_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'in_service' and (
    new.status = 'ready_for_pickup' or (new.status = 'completed' and old.service_mode = 'home_service')
  ) then
    if public.service_appointment_requires_warranty_decision(old.id) then
      raise exception 'Record a warranty decision before finishing this service appointment.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_service_appointment_warranty_decision() from public, anon, authenticated;

create trigger service_appointments_warranty_decision_gate
  before update of status on public.service_appointments
  for each row execute function public.enforce_service_appointment_warranty_decision();

notify pgrst, 'reload schema';
commit;
