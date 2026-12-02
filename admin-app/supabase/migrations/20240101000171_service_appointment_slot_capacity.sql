begin;

-- Each branch accepts one active appointment per 30-minute slot.
create function public.service_appointment_slot_is_booked(
  p_slot timestamptz,
  p_branch_id uuid,
  p_technician_id uuid,
  p_exclude_appointment_id uuid
)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.service_appointments a
    cross join lateral (
      select case when a.status = 'requested' then a.preferred_start_at else a.scheduled_at end as starts_at
    ) slot
    where a.status in ('requested', 'confirmed', 'in_service')
      and a.id is distinct from p_exclude_appointment_id
      and (a.branch_id = p_branch_id or a.assigned_technician_id = p_technician_id)
      and slot.starts_at > p_slot - interval '30 minutes'
      and slot.starts_at < p_slot + interval '30 minutes'
  );
$$;

revoke all on function public.service_appointment_slot_is_booked(timestamptz, uuid, uuid, uuid)
  from public, anon, authenticated;

drop function public.customer_service_appointment_slots(uuid, date);

create or replace function public.customer_service_appointment_slots(
  p_branch_id uuid,
  p_date date,
  p_technician_id uuid default null,
  p_exclude_appointment_id uuid default null
)
returns table (
  hours_configured boolean,
  branch_open boolean,
  slot_time text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_branch_name text;
  v_hours_configured boolean;
  v_is_open boolean;
  v_opens_at time;
  v_closes_at time;
begin
  if auth.uid() is null
    or (
      not public.current_user_has_permission('storefront.access')
      and not public.current_user_has_permission('service_appointments.manage')
    ) then
    raise exception 'Sign in with a customer or appointment manager account to view service times.';
  end if;
  if public.current_user_has_permission('service_appointments.manage')
    and not public.current_user_can_access_branch(p_branch_id) then
    raise exception 'You do not have access to this service branch.';
  end if;
  if (p_technician_id is not null or p_exclude_appointment_id is not null)
    and not public.current_user_has_permission('service_appointments.manage') then
    raise exception 'Only appointment managers can check staff scheduling options.';
  end if;
  if p_technician_id is not null and not exists (
    select 1 from public.service_appointment_technician_options(p_branch_id) t
    where t.id = p_technician_id
  ) then
    raise exception 'Choose an eligible technician for this branch.';
  end if;
  if p_exclude_appointment_id is not null and not exists (
    select 1 from public.service_appointments a
    where a.id = p_exclude_appointment_id and a.branch_id = p_branch_id
  ) then
    raise exception 'Choose an appointment at this branch.';
  end if;
  if p_date is null then
    raise exception 'Choose a service date.';
  end if;

  select b.name into v_branch_name
  from public.branches b
  where b.id = p_branch_id and b.active;
  if v_branch_name is null then
    raise exception 'Choose an active service branch.';
  end if;

  select count(*) = 7 into v_hours_configured
  from public.branch_service_hours h
  where h.branch_id = p_branch_id;
  if not v_hours_configured then
    return query select false, false, null::text;
    return;
  end if;

  select h.is_open, h.opens_at, h.closes_at
  into v_is_open, v_opens_at, v_closes_at
  from public.branch_service_hours h
  where h.branch_id = p_branch_id
    and h.day_of_week = extract(dow from p_date)::smallint;
  if not coalesce(v_is_open, false) then
    return query select true, false, null::text;
    return;
  end if;

  return query
  select
    true,
    true,
    to_char(slot.local_start, 'HH24:MI')
  from generate_series(
    p_date::timestamp,
    p_date::timestamp + interval '1 day' - interval '30 minutes',
    interval '30 minutes'
  ) as slot(local_start)
  where slot.local_start::time >= v_opens_at
    and slot.local_start::time <= v_closes_at - interval '1 hour'
    and (slot.local_start at time zone 'Asia/Manila') > now()
    and not exists (
      select 1
      from public.service_appointment_closures c
      where c.branch_id = p_branch_id
        and c.starts_at < (slot.local_start at time zone 'Asia/Manila') + interval '30 minutes'
        and c.ends_at > (slot.local_start at time zone 'Asia/Manila')
    )
    and not public.service_appointment_slot_is_booked(
      slot.local_start at time zone 'Asia/Manila', p_branch_id, p_technician_id, p_exclude_appointment_id
    )
  order by slot.local_start;

  if not found then
    return query select true, true, null::text;
  end if;
end;
$$;

revoke all on function public.customer_service_appointment_slots(uuid, date, uuid, uuid)
  from public, anon;
grant execute on function public.customer_service_appointment_slots(uuid, date, uuid, uuid)
  to authenticated;

create or replace function public.prevent_service_appointment_slot_overlap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slot timestamptz;
begin
  if tg_op = 'INSERT' and (
    extract(minute from new.preferred_start_at at time zone 'Asia/Manila')::integer not in (0, 30)
    or extract(second from new.preferred_start_at at time zone 'Asia/Manila') <> 0
  ) then
    raise exception 'Appointment requests must start on a 30-minute slot.';
  end if;

  if new.status not in ('requested', 'confirmed', 'in_service') then
    return new;
  end if;
  v_slot := case when new.status = 'requested' then new.preferred_start_at else new.scheduled_at end;
  if v_slot is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status in ('requested', 'confirmed', 'in_service')
    and (old.status = 'requested') = (new.status = 'requested')
    and new.branch_id is not distinct from old.branch_id
    and new.assigned_technician_id is not distinct from old.assigned_technician_id
    and v_slot is not distinct from
      (case when old.status = 'requested' then old.preferred_start_at else old.scheduled_at end) then
    return new;
  end if;

  if extract(minute from v_slot at time zone 'Asia/Manila')::integer not in (0, 30)
    or extract(second from v_slot at time zone 'Asia/Manila') <> 0 then
    raise exception 'Scheduled appointments must start on a 30-minute slot.';
  end if;

  -- Acquire the same branch lock used by closure creation before checking availability.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('service-branch:' || new.branch_id::text, 0)
  );
  if exists (
    select 1 from public.service_appointment_closures c
    where c.branch_id = new.branch_id
      and c.starts_at < v_slot + interval '30 minutes'
      and c.ends_at > v_slot
  ) then
    raise exception 'This time is blocked by a branch closure. Choose another time.';
  end if;
  if public.service_appointment_slot_is_booked(v_slot, new.branch_id, null, new.id) then
    raise exception 'This branch already has an appointment in that 30-minute slot. Choose another time.';
  end if;

  if new.assigned_technician_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('service-technician:' || new.assigned_technician_id::text, 0)
    );
    if public.service_appointment_slot_is_booked(v_slot, null, new.assigned_technician_id, new.id) then
      raise exception 'This technician already has an appointment in that 30-minute slot.';
    end if;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';

commit;
