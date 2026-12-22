begin;

-- Managers retain branch-scoped management. Assigned workers must be opted in.
insert into public.permissions(key,name,description,group_name,surface,sort_order)
values ('service_appointments.no_show','Mark assigned appointments as no-show',
  'Requires assigned appointment work permission. Available after the scheduled day.',
  'Service appointments','admin',103);

-- Both the manager UPDATE and the existing assigned-worker RPC pass through
-- this guard with the appointment row locked. Historical imports are inserts.
create function public.guard_appointment_no_show() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce((
    public.current_user_has_permission('service_appointments.manage')
    and public.current_user_can_access_branch(old.branch_id)
  ) or (
    old.assigned_technician_id = auth.uid()
    and public.current_user_has_permission('service_appointments.work')
    and public.current_user_has_permission('service_appointments.no_show')
    and public.can_access_service_appointment(old.branch_id, old.assigned_technician_id)
  ), false) then
    raise exception 'You cannot mark this appointment as no-show.';
  end if;

  if old.status <> 'confirmed' or old.scheduled_at is null
    or old.scheduled_at >= date_trunc('day', statement_timestamp(), 'Asia/Manila')
    or new.scheduled_at is distinct from old.scheduled_at
    or new.assigned_technician_id is distinct from old.assigned_technician_id
    or new.final_total_minor is distinct from old.final_total_minor
    or new.estimate_minor is distinct from old.estimate_minor then
    raise exception 'Only a missed confirmed appointment can be marked as no-show.';
  end if;
  if exists (select from public.service_appointment_cancellation_requests
    where appointment_id=old.id and status='pending') then
    raise exception 'Review the pending cancellation request first.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_appointment_no_show() from public, anon, authenticated;
create trigger guard_appointment_no_show before update on public.service_appointments
  for each row when (new.status='no_show' and old.status is distinct from new.status)
  execute function public.guard_appointment_no_show();

create or replace function public.admin_appointment_queue_counts(p_branch_id uuid, p_search text, p_date date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'requested', count(*) filter (where a.status = 'requested'),
    'confirmed', count(*) filter (where a.status = 'confirmed'),
    'in_service', count(*) filter (where a.status = 'in_service'),
    'ready_for_pickup', count(*) filter (where a.status = 'ready_for_pickup'),
    'completed', count(*) filter (where a.status = 'completed'),
    'cancelled', count(*) filter (where a.status = 'cancelled'),
    'no_show', count(*) filter (where a.status = 'no_show'),
    'missed', count(*) filter (where a.status = 'confirmed' and a.scheduled_at <
      date_trunc('day', now(), 'Asia/Manila')),
    'all', count(*)
  )
  from public.service_appointments a
  where (p_branch_id is null or a.branch_id = p_branch_id)
    and (p_search = '' or a.appointment_number ilike '%' || p_search || '%'
      or a.customer_name ilike '%' || p_search || '%' or a.contact_number ilike '%' || p_search || '%'
      or a.bike_make ilike '%' || p_search || '%' or a.bike_model ilike '%' || p_search || '%'
      or a.bike_serial_number ilike '%' || p_search || '%' or a.branch_name ilike '%' || p_search || '%')
    and (p_date is null or (
      a.scheduled_at >= (p_date::timestamp at time zone 'Asia/Manila')
      and a.scheduled_at < ((p_date + 1)::timestamp at time zone 'Asia/Manila')
    ));
$$;

commit;
