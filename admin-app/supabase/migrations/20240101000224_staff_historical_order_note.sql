-- Keep encoding metadata private, even for customers who own a linked order.
create function public.staff_historical_order_note(p_order_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select e.details ->> 'notes'
  from public.orders o
  join public.legacy_entries e on e.id = o.legacy_id and e.branch_id = o.branch_id
  where o.id = p_order_id and e.kind = 'order'
    and exists (
      select 1 from public.users u join public.roles r on r.id = u.role_id
      where u.id = auth.uid() and r.scope = 'staff'
    )
    and public.current_user_has_permission('orders.read')
    and public.current_user_can_access_branch(o.branch_id)
$$;

revoke all on function public.staff_historical_order_note(uuid) from public, anon;
grant execute on function public.staff_historical_order_note(uuid) to authenticated;
