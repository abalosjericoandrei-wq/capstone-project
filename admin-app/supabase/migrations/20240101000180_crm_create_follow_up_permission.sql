begin;

insert into public.permissions (key, name, description, group_name, surface, sort_order)
values ('crm.follow_ups.create', 'Create CRM follow-ups', 'Create and assign customer follow-ups.', 'Customer CRM', 'admin', 122)
on conflict (key) do nothing;

-- Full-access roles inherit every registered permission.
insert into public.role_permissions (role_id, permission_key)
select id, 'crm.follow_ups.create' from public.roles
where scope = 'staff' and slug = 'admin' and not is_full_access
on conflict (role_id, permission_key) do nothing;

-- The staff picker also supplies branch options for the existing internal notes form.
create or replace function public.crm_can_assign(p_user_id uuid, p_branch_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.current_user_has_permission('admin.access')
    and public.current_user_has_permission('crm.read')
    and (public.current_user_has_permission('crm.manage') or public.current_user_has_permission('crm.follow_ups.create'))
    and exists (select 1 from public.users actor join public.roles r on r.id = actor.role_id
      where actor.id = auth.uid() and r.scope = 'staff')
    and public.current_user_can_access_branch(p_branch_id)
    and exists (
      select 1 from public.users u join public.roles r on r.id = u.role_id
      where u.id = p_user_id and r.scope = 'staff'
        and (r.is_full_access or (u.branch_id = p_branch_id and (
          select count(distinct rp.permission_key) from public.role_permissions rp where rp.role_id = r.id
            and rp.permission_key in ('admin.access', 'crm.read')
        ) = 2))
    );
$$;

alter policy "CRM managers create follow-ups" on public.crm_follow_ups
  with check (created_by = auth.uid() and public.current_user_has_permission('crm.follow_ups.create')
    and public.crm_can_access_customer(customer_id) and public.crm_can_assign(assignee_id, branch_id));

-- The existing column grant permits updating status only.
create policy "CRM assignees complete follow-ups" on public.crm_follow_ups for update to authenticated
  using (assignee_id = auth.uid() and public.crm_can_access_follow_up(branch_id, assignee_id))
  with check (assignee_id = auth.uid() and status = 'completed'
    and public.crm_can_access_follow_up(branch_id, assignee_id));

drop function public.crm_follow_up_queue(uuid, text);
create function public.crm_follow_up_queue(p_customer_id uuid, p_status text)
returns table (id uuid, customer_id uuid, customer_name text, next_action text, due_on date,
  status text, assignee_name text, branch_name text, assigned_to_me boolean)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.customer_id, coalesce(c.full_name, 'Customer'), f.next_action, f.due_on,
    f.status, coalesce(u.full_name, 'Unassigned'), b.name, coalesce(f.assignee_id = auth.uid(), false)
  from public.crm_follow_ups f join public.branches b on b.id = f.branch_id
  join public.users c on c.id = f.customer_id
  left join public.users u on u.id = f.assignee_id
  where (p_customer_id is null or f.customer_id = p_customer_id)
    and f.status = p_status and public.crm_can_access_customer(f.customer_id)
    and public.crm_can_access_follow_up(f.branch_id, f.assignee_id)
  order by case when f.status = 'open' then f.due_on end asc,
    case when f.status = 'completed' then f.due_on end desc, f.id
  limit 50;
$$;
revoke all on function public.crm_follow_up_queue(uuid, text) from public, anon;
grant execute on function public.crm_follow_up_queue(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
