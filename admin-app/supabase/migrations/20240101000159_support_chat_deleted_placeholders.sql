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
    t.status, t.last_message_at, m.body, coalesce(m.is_deleted, false),
    m.sender_role, m.sender_name, t.channel,
    public.support_chat_thread_is_unread(t.id, auth.uid())
  from public.support_chat_threads t
  left join lateral (
    select case when sm.deleted_at is null and h.message_id is null then sm.body end as body,
      (sm.deleted_at is not null or h.message_id is not null) as is_deleted,
      sm.sender_role, sm.sender_name
    from public.support_chat_messages sm
    left join public.support_chat_message_hides h on h.message_id = sm.id and h.user_id = auth.uid()
    where sm.thread_id = t.id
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

create function public.support_chat_staff_history(
  p_thread_id uuid, p_before_created_at timestamptz, p_before_id uuid
)
returns table (
  id uuid, sender_role text, sender_user_id uuid, sender_name text,
  body text, deleted_at timestamptz, created_at timestamptz,
  external_message_id text, image_paths text[]
)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select m.id, m.sender_role, m.sender_user_id, m.sender_name,
    case when m.deleted_at is null and h.message_id is null then m.body end,
    coalesce(m.deleted_at, h.created_at), m.created_at, m.external_message_id,
    case when m.deleted_at is null and h.message_id is null then m.image_paths else '{}'::text[] end
  from public.support_chat_messages m
  left join public.support_chat_message_hides h on h.message_id = m.id and h.user_id = auth.uid()
  where public.current_user_has_permission('support.chat.manage')
    and m.thread_id = p_thread_id
    and (p_before_created_at is null or (m.created_at, m.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, m.id desc
  limit 50;
$$;
revoke all on function public.support_chat_staff_history(uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.support_chat_staff_history(uuid, timestamptz, uuid) to authenticated;

alter table public.support_chat_messages drop constraint support_chat_messages_external_not_deleted;
alter table public.support_chat_messages add constraint support_chat_messages_external_delete_paths
  check (external_message_id is null or deleted_at is null
    or (sender_user_id is not null and cardinality(image_paths) = 0));

create function public.support_chat_staff_delete(p_message_id uuid, p_staff_id uuid)
returns text[]
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_paths text[];
begin
  select m.image_paths into v_paths from public.support_chat_messages m
  where m.id = p_message_id and m.sender_role = 'staff' and m.sender_user_id = p_staff_id
  for update;
  if not found then
    raise exception 'Only the sender can delete a message for everyone.';
  end if;

  update public.support_chat_messages
  set body = null, deleted_at = now(), deleted_by_user_id = p_staff_id, image_paths = '{}'
  where id = p_message_id and deleted_at is null;
  return v_paths;
end;
$$;
revoke all on function public.support_chat_staff_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.support_chat_staff_delete(uuid, uuid) to service_role;

create or replace function public.support_chat_store_messenger_message(
  p_psid text, p_mid text, p_body text, p_name text, p_avatar text,
  p_sender_role text, p_image_paths text[], p_staff_id uuid default null,
  p_staff_name text default null
)
returns table (message_id uuid, image_paths text[])
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_thread public.support_chat_threads%rowtype;
  v_message public.support_chat_messages%rowtype;
  v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if p_psid is null or p_psid !~ '^[0-9]{1,32}$'
    or p_mid is null or length(p_mid) not between 1 and 512
    or p_sender_role is null or p_sender_role not in ('customer', 'staff')
    or (p_staff_id is not null and p_sender_role <> 'staff') then
    raise exception 'Invalid Messenger message.';
  end if;

  -- Serialize competing webhook deliveries and the local Send API result.
  perform pg_advisory_xact_lock(hashtextextended('messenger:' || p_mid, 0));
  select m.* into v_message from public.support_chat_messages m
  where m.external_message_id = p_mid for update;
  if found then
    if v_message.sender_role <> p_sender_role or not exists (
      select 1 from public.support_chat_threads t
      where t.id = v_message.thread_id and t.messenger_psid = p_psid
    ) then
      raise exception 'Messenger message identity does not match its conversation.';
    end if;
    if v_message.deleted_at is not null then
      return query select v_message.id, '{}'::text[];
      return;
    end if;
    if (p_staff_id is not null and v_message.sender_user_id is null)
      or (cardinality(v_message.image_paths) = 0 and cardinality(v_paths) > 0) then
      update public.support_chat_messages as m
      set sender_user_id = coalesce(m.sender_user_id, p_staff_id),
          sender_name = case when m.sender_user_id is null and p_staff_id is not null
            then coalesce(nullif(btrim(p_staff_name), ''), 'Staff') else m.sender_name end,
          image_paths = case when cardinality(m.image_paths) = 0 then v_paths else m.image_paths end,
          body = case when cardinality(m.image_paths) = 0 and cardinality(v_paths) > 0
            then p_body else m.body end
      where m.id = v_message.id returning m.* into v_message;
    end if;
    return query select v_message.id, v_message.image_paths;
    return;
  end if;

  insert into public.support_chat_threads as t (
    channel, messenger_psid, messenger_avatar_url, customer_kind, customer_name
  ) values ('messenger', p_psid, p_avatar, 'guest', p_name)
  on conflict (messenger_psid) do update
    set customer_name = case when t.customer_name = 'Messenger customer' then excluded.customer_name else t.customer_name end,
        messenger_avatar_url = coalesce(t.messenger_avatar_url, excluded.messenger_avatar_url)
  returning * into v_thread;

  insert into public.support_chat_messages as m (
    thread_id, sender_role, sender_user_id, sender_name, body, external_message_id, image_paths
  ) values (
    v_thread.id, p_sender_role, p_staff_id,
    case when p_sender_role = 'customer' then v_thread.customer_name
      when p_staff_id is null then 'Facebook Page'
      else coalesce(nullif(btrim(p_staff_name), ''), 'Staff') end,
    p_body, p_mid, v_paths
  ) returning m.* into v_message;

  if p_sender_role = 'customer' and v_thread.status = 'resolved' then
    update public.support_chat_threads set status = 'open', resolved_at = null, resolved_by = null
    where id = v_thread.id;
  end if;
  return query select v_message.id, v_message.image_paths;
end;
$$;

commit;
