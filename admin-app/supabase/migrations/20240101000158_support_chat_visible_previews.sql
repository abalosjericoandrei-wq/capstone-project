begin;
create or replace function public.support_chat_list_threads(
  p_status text default null,
  p_search text default null,
  p_before_last_message_at timestamptz default null,
  p_before_thread_id uuid default null,
  p_limit integer default 50
)
returns table (
  id uuid,
  customer_kind text,
  customer_name text,
  guest_email text,
  guest_phone text,
  status text,
  last_message_at timestamptz,
  last_message_body text,
  last_message_deleted boolean,
  last_sender_role text,
  last_sender_name text,
  channel text,
  is_unread boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.current_user_has_permission('support.chat.manage') then
    raise exception 'You do not have permission to view customer chats.';
  end if;
  if (p_status is not null and p_status not in ('open', 'resolved'))
    or (p_search is not null and length(btrim(p_search)) > 100)
    or p_limit not between 1 and 50
    or ((p_before_last_message_at is null) <> (p_before_thread_id is null)) then
    raise exception 'Invalid chat inbox request.';
  end if;

  return query
  select t.id, t.customer_kind, t.customer_name, t.guest_email, t.guest_phone,
    t.status, t.last_message_at, m.body, m.deleted_at is not null,
    m.sender_role, m.sender_name, t.channel,
    public.support_chat_thread_is_unread(t.id, auth.uid())
  from public.support_chat_threads t
  left join lateral (
    select sm.body, sm.deleted_at, sm.sender_role, sm.sender_name
    from public.support_chat_messages sm
    where sm.thread_id = t.id
      and sm.deleted_at is null
      and not exists (
        select 1 from public.support_chat_message_hides h
        where h.message_id = sm.id and h.user_id = auth.uid()
      )
    order by sm.created_at desc, sm.id desc
    limit 1
  ) m on true
  where (exists (
      select 1 from public.support_chat_messages customer_message
      where customer_message.thread_id = t.id and (t.channel = 'messenger' or customer_message.sender_role = 'customer')
    ))
    and (p_status is null or t.status = p_status)
    and (
      nullif(btrim(p_search), '') is null
      or t.customer_name ilike '%' || btrim(p_search) || '%'
      or coalesce(t.guest_email, '') ilike '%' || btrim(p_search) || '%'
      or coalesce(t.guest_phone, '') ilike '%' || btrim(p_search) || '%'
      or coalesce(m.body, '') ilike '%' || btrim(p_search) || '%'
    )
    and (
      p_before_last_message_at is null
      or (t.last_message_at, t.id) < (p_before_last_message_at, p_before_thread_id)
    )
  order by t.last_message_at desc, t.id desc
  limit p_limit;
end;
$$;

create function public.broadcast_support_chat_message_removal()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, realtime, pg_temp
as $$
declare
  v_thread_id uuid;
begin
  if tg_table_name = 'support_chat_message_hides' then
    select thread_id into v_thread_id from public.support_chat_messages where id = new.message_id;
    perform realtime.send('{}'::jsonb, 'chat_changed', 'support-chat:staff-inbox', true);
  elsif tg_op = 'DELETE' then
    v_thread_id := old.thread_id;
    perform realtime.send('{}'::jsonb, 'chat_changed', 'support-chat:staff-inbox', true);
  else
    v_thread_id := new.thread_id;
  end if;

  perform realtime.send('{}'::jsonb, 'chat_removed', 'support-chat:thread:' || v_thread_id::text, true);
  return null;
end;
$$;

revoke all on function public.broadcast_support_chat_message_removal() from public, anon, authenticated;

create trigger support_chat_messages_broadcast_soft_delete
  after update of deleted_at on public.support_chat_messages
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.broadcast_support_chat_message_removal();

create trigger support_chat_messages_broadcast_delete
  after delete on public.support_chat_messages
  for each row execute function public.broadcast_support_chat_message_removal();

create trigger support_chat_hides_broadcast_staff
  after insert on public.support_chat_message_hides
  for each row when (new.user_id is not null)
  execute function public.broadcast_support_chat_message_removal();

commit;