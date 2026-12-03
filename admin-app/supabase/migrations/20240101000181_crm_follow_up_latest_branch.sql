begin;

-- Follow-up routing uses the customer's latest branch even when the caller cannot
-- read the underlying order or appointment. Customer CRM access is still required.
create function public.crm_customer_latest_branch(p_customer_id uuid)
returns table (branch_id uuid, branch_name text)
language sql stable security definer set search_path = ''
as $$
  select b.id, case when public.current_user_can_access_branch(b.id) then b.name end
  from public.users c
  left join lateral (
    select touch.branch_id
    from (
      select o.branch_id, o.created_at, o.id, 0 as source
      from public.orders o where o.customer_id = c.id and o.branch_id is not null
      union all
      select a.branch_id, a.created_at, a.id, 1
      from public.service_appointments a where a.customer_id = c.id and a.branch_id is not null
    ) touch
    order by touch.created_at desc nulls last, touch.source, touch.id desc
    limit 1
  ) latest on true
  left join public.branches b on b.id = coalesce(latest.branch_id, c.branch_id)
  where c.id = p_customer_id and public.crm_can_access_customer(c.id);
$$;

revoke all on function public.crm_customer_latest_branch(uuid) from public, anon;
grant execute on function public.crm_customer_latest_branch(uuid) to authenticated;

alter policy "CRM managers create follow-ups" on public.crm_follow_ups
  with check (
    created_by = auth.uid()
    and public.current_user_has_permission('crm.follow_ups.create')
    and public.crm_can_assign(assignee_id, branch_id)
    and exists (
      select 1 from public.crm_customer_latest_branch(customer_id) latest
      where latest.branch_id is null or latest.branch_id = crm_follow_ups.branch_id
    )
  );

notify pgrst, 'reload schema';
commit;
