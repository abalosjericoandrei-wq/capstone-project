begin;

-- One shared internal thread, with no customer or Messenger identity.
alter table public.support_chat_threads drop constraint support_chat_threads_channel_check;
alter table public.support_chat_threads add constraint support_chat_threads_channel_check
  check (channel in ('web', 'messenger', 'staff_group'));
alter table public.support_chat_threads
  drop constraint support_chat_threads_channel_identity_check,
  add constraint support_chat_threads_channel_identity_check check (
    (channel = 'staff_group'
      and id = 'c1a7538c-ff25-4fd1-953a-b963067f15d0'
      and customer_kind = 'account' and customer_user_id is null
      and guest_email is null and guest_phone is null and guest_email_verified_at is null
      and messenger_psid is null and messenger_avatar_url is null and status = 'open')
    or (channel = 'messenger' and messenger_psid is not null
      and customer_kind = 'guest' and customer_user_id is null
      and guest_email is null and guest_phone is null and guest_email_verified_at is null)
    or (channel = 'web' and messenger_psid is null and messenger_avatar_url is null and (
      (customer_kind = 'account' and guest_email is null and guest_phone is null)
      or (
        customer_kind = 'guest'
        and customer_user_id is null
        and (
          (
            guest_email is not null
            and guest_phone is null
            and guest_email = lower(btrim(guest_email))
            and guest_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
          )
          or (
            guest_email is null
            and guest_phone is not null
            and guest_phone ~ '^\+?[0-9][0-9() .-]{5,23}$'
            and length(regexp_replace(guest_phone, '[^0-9]', '', 'g')) between 7 and 15
          )
        )
      )
    ))
  );

insert into public.support_chat_threads (id, channel, customer_kind, customer_name)
values ('c1a7538c-ff25-4fd1-953a-b963067f15d0', 'staff_group', 'account', 'Staff Group Chat');

create function public.can_access_staff_group_chat()
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and r.scope = 'staff'
  ) and public.current_user_has_permission('admin.access')
    and public.current_user_has_permission('support.chat.manage');
$$;
revoke all on function public.can_access_staff_group_chat() from public, anon, authenticated;
grant execute on function public.can_access_staff_group_chat() to authenticated;

create policy "Only authorized staff read the internal thread"
  on public.support_chat_threads as restrictive for select to authenticated
  using (channel <> 'staff_group' or public.can_access_staff_group_chat());

create policy "Only authorized staff read internal messages"
  on public.support_chat_messages as restrictive for select to authenticated
  using (thread_id <> 'c1a7538c-ff25-4fd1-953a-b963067f15d0' or public.can_access_staff_group_chat());

create policy "Only authorized staff receive internal chat changes"
  on realtime.messages as restrictive for select to authenticated
  using (realtime.topic() <> 'support-chat:thread:c1a7538c-ff25-4fd1-953a-b963067f15d0'
    or public.can_access_staff_group_chat());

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
  if (p_status is not null and p_status not in ('open', 'resolved', 'staff_group'))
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
  where (
    (p_status = 'staff_group' and t.channel = 'staff_group' and public.can_access_staff_group_chat())
    or (p_status is distinct from 'staff_group' and t.channel <> 'staff_group' and exists (
      select 1 from public.support_chat_messages customer_message
      where customer_message.thread_id = t.id and (t.channel = 'messenger' or customer_message.sender_role = 'customer')
    )))
    and (p_status is null or p_status = 'staff_group' or t.status = p_status)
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

drop function public.support_chat_staff_history(uuid, timestamptz, uuid);
create function public.support_chat_staff_history(
  p_thread_id uuid, p_before_created_at timestamptz, p_before_id uuid
)
returns table (
  id uuid, sender_role text, sender_user_id uuid, sender_name text,
  body text, deleted_at timestamptz, created_at timestamptz,
  external_message_id text, image_paths text[], sender_avatar_url text
)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select m.id, m.sender_role, m.sender_user_id, m.sender_name,
    case when m.deleted_at is null and h.message_id is null then m.body end,
    coalesce(m.deleted_at, h.created_at), m.created_at, m.external_message_id,
    case when m.deleted_at is null and h.message_id is null then m.image_paths else '{}'::text[] end,
    case when t.channel = 'staff_group' then u.avatar_url end
  from public.support_chat_messages m
  join public.support_chat_threads t on t.id = m.thread_id
  left join public.users u on u.id = m.sender_user_id
  left join public.support_chat_message_hides h on h.message_id = m.id and h.user_id = auth.uid()
  where public.current_user_has_permission('support.chat.manage')
    and (t.channel <> 'staff_group' or public.can_access_staff_group_chat())
    and m.thread_id = p_thread_id
    and (p_before_created_at is null or (m.created_at, m.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, m.id desc
  limit 50;
$$;
revoke all on function public.support_chat_staff_history(uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.support_chat_staff_history(uuid, timestamptz, uuid) to authenticated;

create or replace function public.support_chat_send_message(
  p_thread_id uuid,
  p_body text,
  p_guest_token_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_thread public.support_chat_threads%rowtype;
  v_sender_role text;
  v_sender_user_id uuid := auth.uid();
  v_sender_name text;
  v_message_id uuid;
begin
  if p_body is null or length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'Messages must contain between 1 and 4000 characters.';
  end if;

  select * into v_thread
  from public.support_chat_threads
  where id = p_thread_id
  for update;
  if not found then
    raise exception 'Chat not found.';
  end if;

  if v_thread.channel = 'staff_group'
    and (p_guest_token_hash is not null or not public.can_access_staff_group_chat()) then
    raise exception 'You do not have permission to use Staff Group Chat.';
  end if;

  if p_guest_token_hash is not null then
    if auth.uid() is not null or p_guest_token_hash !~ '^[a-f0-9]{64}$'
      or not exists (
        select 1
        from public.support_chat_guest_sessions s
        where s.thread_id = p_thread_id
          and s.token_hash = p_guest_token_hash
          and s.expires_at > now()
      ) then
      raise exception 'Guest chat access is invalid or expired.';
    end if;
    v_sender_role := 'customer';
    v_sender_user_id := null;
    v_sender_name := v_thread.customer_name;
  elsif auth.uid() is null then
    raise exception 'Sign in or recover guest chat access before sending messages.';
  elsif public.current_user_has_permission('support.chat.manage') then
    v_sender_role := 'staff';
    select coalesce(nullif(btrim(full_name), ''), 'Staff')
    into v_sender_name
    from public.users
    where id = auth.uid();
  elsif v_thread.customer_user_id = auth.uid()
    and public.current_user_has_permission('storefront.access')
    and exists (
      select 1 from public.users u
      join public.roles r on r.id = u.role_id
      where u.id = auth.uid() and r.scope = 'customer'
    ) then
    v_sender_role := 'customer';
    select coalesce(nullif(btrim(full_name), ''), 'Customer')
    into v_sender_name
    from public.users
    where id = auth.uid();
  else
    raise exception 'You cannot send messages in this chat.';
  end if;

  if exists (
    select 1
    from public.support_chat_messages m
    where m.thread_id = p_thread_id
      and m.sender_role = v_sender_role
      and m.sender_user_id is not distinct from v_sender_user_id
      and m.created_at > now() - interval '1 second'
  ) then
    raise exception 'Please wait a moment before sending another message.';
  end if;

  insert into public.support_chat_messages (
    thread_id, sender_role, sender_user_id, sender_name, body
  )
  values (
    p_thread_id, v_sender_role, v_sender_user_id, v_sender_name, btrim(p_body)
  )
  returning id into v_message_id;

  if v_sender_role = 'customer' then
    update public.support_chat_threads
    set status = 'open', resolved_at = null, resolved_by = null
    where id = p_thread_id and status = 'resolved';
  end if;

  return v_message_id;
end;
$$;

create function public.guard_staff_group_hide()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.can_access_staff_group_chat() and exists (
    select 1 from public.support_chat_messages where id = new.message_id
      and thread_id = 'c1a7538c-ff25-4fd1-953a-b963067f15d0'
  ) then
    raise exception 'You do not have permission to use Staff Group Chat.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_staff_group_hide() from public, anon, authenticated;
create trigger support_chat_guard_staff_group_hide
  before insert on public.support_chat_message_hides
  for each row execute function public.guard_staff_group_hide();

commit;