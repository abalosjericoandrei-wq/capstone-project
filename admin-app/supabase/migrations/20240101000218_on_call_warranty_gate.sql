begin;

-- Migration 212 introduced scoped access for assigned on-call staff but missed
-- this RPC. The pickup trigger and the browser both call this same function.
create or replace function public.service_appointment_requires_warranty_decision(p_appointment_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_decision text;
begin
  if not exists (
    select 1 from public.service_appointments a
    where a.id = p_appointment_id and auth.uid() is not null
      and public.can_access_service_appointment(a.branch_id, a.assigned_technician_id)
      and (public.current_user_has_permission('service_appointments.manage')
        or (a.assigned_technician_id = auth.uid()
          and public.current_user_has_permission('service_appointments.work')))
  ) then
    raise exception 'This appointment is unavailable or outside your warranty access.';
  end if;

  select c.decision into v_decision from public.service_warranty_cases c
  where c.appointment_id = p_appointment_id;
  if found then
    return v_decision is null or v_decision not in ('covered_repair','paid_repair','replacement_approved','further_review');
  end if;

  return exists (
    select 1 from public.preview_staff_service_warranty(p_appointment_id) as candidate
    where candidate.serial is not null
  );
end;
$$;

-- An unopened task has no unit subscription. Send only its ID to the current
-- assignee when a case changes, never findings or customer data.
create policy "Assigned technician warranty signals" on realtime.messages
for select to authenticated using (
  extension = 'broadcast' and realtime.topic() = 'task-warranty:' || auth.uid()::text
  and public.current_user_has_permission('service_appointments.work')
);

create function public.signal_task_warranty_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  task uuid := coalesce(new.appointment_id,old.appointment_id);
  technician uuid;
begin
  select assigned_technician_id into technician from public.service_appointments where id=task;
  if technician is not null then
    perform realtime.send(jsonb_build_object('appointmentId',task),'changed','task-warranty:'||technician,true);
  end if;
  return null;
end;
$$;
revoke all on function public.signal_task_warranty_change() from public,anon,authenticated;
create trigger signal_task_warranty_change after insert or delete or update of unit_id,decision,decided_at
  on public.service_warranty_cases for each row execute function public.signal_task_warranty_change();

notify pgrst, 'reload schema';
commit;
