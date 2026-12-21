alter table public.business_settings
  add column messenger_integration_enabled boolean not null default true;

-- Read a fresh setting per database statement. Credentials remain server-only.
create function public.messenger_integration_is_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select messenger_integration_enabled from public.business_settings where id=1),false);
$$;
revoke all on function public.messenger_integration_is_enabled() from public,anon;
grant execute on function public.messenger_integration_is_enabled() to authenticated,service_role;

create function public.guard_paused_messenger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  thread_id uuid;
  message_id uuid;
begin
  if public.messenger_integration_is_enabled() then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  if tg_table_name='support_chat_threads' then
    if (tg_op<>'INSERT' and old.channel='messenger') or (tg_op<>'DELETE' and new.channel='messenger') then
      raise exception 'Facebook Messenger integration is disabled.';
    end if;
  elsif tg_table_name='support_chat_message_hides' then
    message_id:=case when tg_op='DELETE' then old.message_id else new.message_id end;
    if exists (
      select 1 from public.support_chat_messages m
      join public.support_chat_threads t on t.id=m.thread_id
      where (m.id=message_id or (tg_op='UPDATE' and m.id=old.message_id))
        and t.channel='messenger'
    ) then raise exception 'Facebook Messenger integration is disabled.'; end if;
  else
    thread_id:=case when tg_op='DELETE' then old.thread_id else new.thread_id end;
    if exists(select 1 from public.support_chat_threads t where (t.id=thread_id or (tg_op='UPDATE' and t.id=old.thread_id)) and t.channel='messenger') then
      raise exception 'Facebook Messenger integration is disabled.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger paused_messenger_threads before insert or update or delete on public.support_chat_threads
  for each row execute function public.guard_paused_messenger();
create trigger paused_messenger_messages before insert or update or delete on public.support_chat_messages
  for each row execute function public.guard_paused_messenger();
create trigger paused_messenger_message_hides before insert or update or delete on public.support_chat_message_hides
  for each row execute function public.guard_paused_messenger();
revoke all on function public.guard_paused_messenger() from public,anon,authenticated;

-- Suppress actionable unread indicators without changing read markers.
alter function public.support_chat_thread_is_unread(uuid,uuid) rename to support_chat_thread_has_unread_messages;
revoke all on function public.support_chat_thread_has_unread_messages(uuid,uuid) from public,anon,authenticated;
create function public.support_chat_thread_is_unread(p_thread_id uuid,p_user_id uuid) returns boolean
language sql stable set search_path = public,pg_temp as $$
  select exists(select 1 from public.support_chat_threads t where t.id=p_thread_id
    and (t.channel<>'messenger' or public.messenger_integration_is_enabled()))
    and public.support_chat_thread_has_unread_messages(p_thread_id,p_user_id);
$$;
revoke all on function public.support_chat_thread_is_unread(uuid,uuid) from public,anon,authenticated;

-- Already open conversations and staff counts share the existing inbox channel.
create function public.broadcast_messenger_setting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb,'messenger_setting_changed','support-chat:staff-inbox',true);
  return new;
end;
$$;
create trigger messenger_setting_changed after update of messenger_integration_enabled on public.business_settings
  for each row when (old.messenger_integration_enabled is distinct from new.messenger_integration_enabled)
  execute function public.broadcast_messenger_setting();
revoke all on function public.broadcast_messenger_setting() from public,anon,authenticated;

do $$
declare body text;
begin
  body:=pg_get_functiondef('public.support_chat_mark_thread_read(uuid,uuid)'::regprocedure);
  body:=replace(body,'  insert into public.support_chat_thread_reads',
    $guard$  if not public.messenger_integration_is_enabled() and exists (
      select 1 from public.support_chat_threads where id=p_thread_id and channel='messenger'
    ) then return; end if;
  insert into public.support_chat_thread_reads$guard$);
  execute body;
end;
$$;
notify pgrst,'reload schema';
