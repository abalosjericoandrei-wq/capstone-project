begin;

create function public.crm_can_access_follow_up(p_branch_id uuid, p_assignee_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
    and public.current_user_has_permission('admin.access')
    and public.current_user_has_permission('crm.read')
    and exists (
      select 1 from public.users u join public.roles r on r.id = u.role_id
      where u.id = auth.uid() and r.scope = 'staff'
        and (r.is_full_access or u.id = p_assignee_id or u.branch_id = p_branch_id)
    );
$$;

revoke all on function public.crm_can_access_follow_up(uuid, uuid) from public, anon;
grant execute on function public.crm_can_access_follow_up(uuid, uuid) to authenticated;

alter policy "CRM staff read follow-ups" on public.crm_follow_ups
  using (public.crm_can_access_follow_up(branch_id, assignee_id));

alter policy "CRM managers update follow-ups" on public.crm_follow_ups
  using (public.current_user_has_permission('crm.manage') and public.crm_can_access_follow_up(branch_id, assignee_id))
  with check (public.current_user_has_permission('crm.manage') and public.crm_can_access_follow_up(branch_id, assignee_id));

drop function public.crm_follow_up_page(text, boolean, text, text, integer);

create function public.crm_follow_up_page(
  p_status text, p_mine boolean, p_due text, p_search text, p_offset integer
)
returns table (id uuid, customer_id uuid, customer_name text, next_action text, due_on date,
  status text, assignee_name text, branch_name text, can_view_customer boolean, assigned_to_me boolean)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.customer_id, coalesce(nullif(btrim(c.full_name), ''), 'Customer'), f.next_action,
    f.due_on, f.status,
    case when f.assignee_id is null then 'Unassigned'
      else coalesce(nullif(btrim(u.full_name), ''), 'Staff member') end,
    b.name, public.crm_can_access_customer(f.customer_id), coalesce(f.assignee_id = auth.uid(), false)
  from public.crm_follow_ups f join public.branches b on b.id = f.branch_id
  join public.users c on c.id = f.customer_id
  left join public.users u on u.id = f.assignee_id
  cross join lateral (select (now() at time zone 'Asia/Manila')::date as today) calendar
  where f.status = p_status and (not coalesce(p_mine, false) or f.assignee_id = auth.uid())
    and public.crm_can_access_follow_up(f.branch_id, f.assignee_id)
    and (p_status = 'completed' or case coalesce(p_due, 'any')
      when 'any' then true
      when 'overdue' then f.due_on < calendar.today
      when 'today' then f.due_on = calendar.today
      when 'upcoming' then f.due_on > calendar.today
      else false
    end)
    and (coalesce(btrim(p_search), '') = '' or strpos(lower(coalesce(c.full_name, '')), lower(btrim(p_search))) > 0
      or strpos(lower(f.next_action), lower(btrim(p_search))) > 0
      or strpos(lower(b.name), lower(btrim(p_search))) > 0)
  order by case when f.status = 'open' then f.due_on end,
    case when f.status = 'completed' then f.due_on end desc, f.id
  limit 51 offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.crm_follow_up_page(text, boolean, text, text, integer) from public, anon, authenticated;
grant execute on function public.crm_follow_up_page(text, boolean, text, text, integer) to authenticated;
notify pgrst, 'reload schema';

alter table public.notifications
  drop constraint notifications_event_type_check,
  drop constraint notifications_entity_type_check,
  add constraint notifications_event_type_check check (event_type in (
    'new_order', 'service_request', 'technician_assignment', 'low_stock', 'out_of_stock', 'crm_follow_up_assignment'
  )),
  add constraint notifications_entity_type_check check (entity_type in (
    'order', 'service_appointment', 'product_variant', 'crm_follow_up'
  ));

create function public.notify_crm_follow_up_assignment()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.assignee_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then
    return new;
  end if;
  insert into public.notifications (
    recipient_user_id, event_type, title, message, href, entity_type, entity_id, branch_id
  )
  select u.id, 'crm_follow_up_assignment', 'CRM follow-up assigned',
    'A follow-up due ' || to_char(new.due_on, 'Mon DD, YYYY') || ' was assigned to you.',
    '/admin/crm/follow-ups?assignee=mine' || case when new.status = 'completed' then '&status=completed' else '' end,
    'crm_follow_up', new.id, new.branch_id
  from public.users u join public.roles r on r.id = u.role_id
  where u.id = new.assignee_id and r.scope = 'staff'
    and (r.is_full_access or (
      select count(distinct rp.permission_key) from public.role_permissions rp
      where rp.role_id = r.id and rp.permission_key in ('admin.access', 'crm.read')
    ) = 2);
  return new;
end;
$$;

revoke all on function public.notify_crm_follow_up_assignment() from public, anon, authenticated;
create trigger crm_follow_ups_notify_assignee
  after insert or update of assignee_id on public.crm_follow_ups
  for each row execute function public.notify_crm_follow_up_assignment();

alter publication supabase_realtime add table public.crm_follow_ups;
commit;
