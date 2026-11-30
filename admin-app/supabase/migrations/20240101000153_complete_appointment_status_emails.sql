begin;

drop function public.appointment_status_email_details(uuid, text, timestamptz);
create function public.appointment_status_email_details(
  p_id uuid, p_event text, p_scheduled_at timestamptz
)
returns table (
  email text, appointment_id uuid, appointment_number text,
  customer_name text, branch_name text, scheduled_at timestamptz,
  service_type text, service_mode text, bike_make text,
  bike_model text, bike_serial_number text,
  branch_address text, cancellation_reason text, final_total_minor integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select au.email::text, a.id, a.appointment_number, a.customer_name,
    a.branch_name, a.scheduled_at, a.service_type, a.service_mode,
    a.bike_make, a.bike_model, a.bike_serial_number,
    b.address, coalesce(a.cancellation_reason, r.reason), a.final_total_minor
  from public.service_appointments a
  join auth.users au on au.id = a.customer_id
  left join public.branches b on b.id = a.branch_id
  left join public.service_appointment_cancellation_requests r on p_event = 'approved'
    and r.id = p_id and r.appointment_id = a.id and r.customer_id = a.customer_id and r.status = 'approved'
  where au.email_confirmed_at is not null and nullif(au.email, '') is not null
    and (
      (p_event in ('confirmed', 'rescheduled') and a.id = p_id
        and a.status in ('confirmed', 'in_service', 'ready_for_pickup')
        and a.scheduled_at = p_scheduled_at)
      or (p_event in ('cancelled', 'completed') and a.id = p_id and a.status = p_event)
      or (p_event in ('approved', 'rejected') and exists (
        select 1 from public.service_appointment_cancellation_requests r
        where r.id = p_id and r.appointment_id = a.id
          and r.customer_id = a.customer_id and r.status = p_event
      ))
    );
$$;

revoke all on function public.appointment_status_email_details(uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.appointment_status_email_details(uuid, text, timestamptz)
  to service_role;

notify pgrst, 'reload schema';

drop function public.set_assigned_service_appointment_status(uuid, text);
create or replace function public.set_assigned_service_appointment_status(
  p_appointment_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  if not coalesce(public.current_user_has_permission('service_appointments.work'), false)
    or p_status is null or p_status not in ('in_service', 'ready_for_pickup', 'completed', 'no_show') then
    raise exception 'You do not have permission to set this appointment status.';
  end if;
  select status into v_status from public.service_appointments
  where id = p_appointment_id
    and assigned_technician_id = auth.uid()
    and public.current_user_can_access_branch(branch_id)
  for update;
  if not found then
    raise exception 'This appointment is not assigned to you or is unavailable.';
  end if;
  if v_status = p_status then return false; end if;
  update public.service_appointments set status = p_status, updated_by = auth.uid()
  where id = p_appointment_id;
  return true;
end;
$$;

revoke all on function public.set_assigned_service_appointment_status(uuid, text) from public, anon;
grant execute on function public.set_assigned_service_appointment_status(uuid, text) to authenticated;

commit;
