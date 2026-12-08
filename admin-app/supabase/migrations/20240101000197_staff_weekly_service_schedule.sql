create function public.staff_service_schedule_availability(
  p_branch_id uuid, p_week_start date
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or not coalesce(public.current_user_has_permission('service_appointments.read'), false)
    or not coalesce(public.current_user_can_access_branch(p_branch_id), false)
    or not exists (
      select 1 from public.service_appointment_branch_options() b where b.id = p_branch_id
    ) then
    raise exception 'You cannot view the schedule for this branch.';
  end if;

  return jsonb_build_object(
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day_of_week', h.day_of_week, 'is_open', h.is_open,
        'opens_at', h.opens_at, 'closes_at', h.closes_at
      ) order by h.day_of_week)
      from public.branch_service_hours h where h.branch_id = p_branch_id
    ), '[]'::jsonb),
    'closures', coalesce((
      select jsonb_agg(jsonb_build_object('starts_at', c.starts_at, 'ends_at', c.ends_at) order by c.starts_at)
      from public.service_appointment_closures c
      where c.branch_id = p_branch_id
        and c.starts_at < ((p_week_start + 7)::timestamp at time zone 'Asia/Manila')
        and c.ends_at > (p_week_start::timestamp at time zone 'Asia/Manila')
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.staff_service_schedule_availability(uuid, date) from public, anon;
grant execute on function public.staff_service_schedule_availability(uuid, date) to authenticated;
notify pgrst, 'reload schema';
