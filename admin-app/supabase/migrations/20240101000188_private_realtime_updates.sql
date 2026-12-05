begin;

create function public.can_receive_guest_chat_broadcast()
returns boolean language sql stable security definer set search_path = ''
as $$
  select realtime.topic() ~ '^support-chat:guest:[a-f0-9]{64}$'
    and exists (
      select 1 from public.support_chat_guest_sessions s
      where s.realtime_key = split_part(realtime.topic(), ':', 3)
        and s.expires_at > now()
    );
$$;

revoke all on function public.can_receive_guest_chat_broadcast() from public, authenticated;
grant execute on function public.can_receive_guest_chat_broadcast() to anon;

alter policy "Guest sessions receive chat invalidations" on realtime.messages
  using (extension = 'broadcast' and public.can_receive_guest_chat_broadcast());

create policy "CRM staff receive their follow-up invalidations"
  on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and realtime.topic() = 'crm:follow-ups:' || auth.uid()::text
    and public.current_user_has_permission('admin.access')
    and public.current_user_has_permission('crm.read')
  );

create function public.broadcast_crm_follow_up_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Include both audiences so a reassignment refreshes the queue it left.
  perform realtime.send('{}'::jsonb, 'follow_ups_changed', 'crm:follow-ups:' || u.id::text, true)
  from public.users u
  join public.roles r on r.id = u.role_id
  where r.scope = 'staff'
    and (
      r.is_full_access
      or (
        (u.branch_id in (old.branch_id, new.branch_id) or u.id in (old.assignee_id, new.assignee_id))
        and (
          select count(distinct rp.permission_key)
          from public.role_permissions rp
          where rp.role_id = r.id and rp.permission_key in ('admin.access', 'crm.read')
        ) = 2
      )
    );
  return null;
end;
$$;

revoke all on function public.broadcast_crm_follow_up_change() from public, anon, authenticated;

create trigger crm_follow_up_invalidations
  after insert or update or delete on public.crm_follow_ups
  for each row execute function public.broadcast_crm_follow_up_change();

-- Postgres Changes cannot apply row policies to deleted records.
alter publication supabase_realtime drop table public.crm_follow_ups;

commit;
