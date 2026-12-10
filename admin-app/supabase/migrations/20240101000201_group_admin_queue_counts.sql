begin;

create function public.admin_order_queue_counts(
  p_branch_id uuid, p_search text, p_start timestamptz, p_end timestamptz
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'pending', count(*) filter (where o.status in ('awaiting_confirmation', 'awaiting_payment')),
    'confirmed', count(*) filter (where o.status = 'confirmed' and o.fulfillment_status = 'unfulfilled'),
    'for_pickup_delivery', count(*) filter (
      where o.status = 'confirmed' and o.fulfillment_status in ('ready_for_pickup', 'out_for_delivery')
    ),
    'completed', count(*) filter (where o.status = 'completed'),
    'cancelled', count(*) filter (where o.status in ('cancelled', 'expired')),
    'all', count(*)
  )
  from public.orders o
  where (p_branch_id is null or o.branch_id = p_branch_id)
    and (p_search = '' or o.order_number ilike '%' || p_search || '%'
      or o.customer_name ilike '%' || p_search || '%' or o.contact_number ilike '%' || p_search || '%')
    and (
      (p_start is null and p_end is null)
      or ((p_start is null or o.created_at >= p_start) and (p_end is null or o.created_at < p_end))
      or ((p_start is null or o.completed_at >= p_start) and (p_end is null or o.completed_at < p_end))
      or ((p_start is null or o.cancelled_at >= p_start) and (p_end is null or o.cancelled_at < p_end))
      or ((p_start is null or o.updated_at >= p_start) and (p_end is null or o.updated_at < p_end))
    );
$$;

create function public.admin_appointment_queue_counts(p_branch_id uuid, p_search text, p_date date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'requested', count(*) filter (where a.status = 'requested'),
    'confirmed', count(*) filter (where a.status = 'confirmed'),
    'in_service', count(*) filter (where a.status = 'in_service'),
    'ready_for_pickup', count(*) filter (where a.status = 'ready_for_pickup'),
    'completed', count(*) filter (where a.status = 'completed'),
    'cancelled_group', count(*) filter (where a.status in ('cancelled', 'no_show'))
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

revoke all on function public.admin_order_queue_counts(uuid, text, timestamptz, timestamptz),
  public.admin_appointment_queue_counts(uuid, text, date) from public, anon;
grant execute on function public.admin_order_queue_counts(uuid, text, timestamptz, timestamptz),
  public.admin_appointment_queue_counts(uuid, text, date) to authenticated;

notify pgrst, 'reload schema';
commit;
