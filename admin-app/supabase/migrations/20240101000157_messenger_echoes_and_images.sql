begin;

alter table public.support_chat_messages
  add column image_paths text[] not null default '{}' check (
    cardinality(image_paths) <= 30
    and (cardinality(image_paths) = 0 or external_message_id is not null)
  ),
  drop constraint support_chat_messages_check1,
  add constraint support_chat_messages_staff_identity_check
    check (sender_role <> 'staff' or sender_user_id is not null or external_message_id is not null);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('messenger-chat-images', 'messenger-chat-images', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']);

create policy "Chat staff can stage their own Messenger images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'messenger-chat-images'
    and public.current_user_has_permission('support.chat.manage')
    and storage.foldername(name) = array['uploads', auth.uid()::text]
  );

create policy "Chat staff can read their own staged Messenger images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'messenger-chat-images'
    and public.current_user_has_permission('support.chat.manage')
    and storage.foldername(name) = array['uploads', auth.uid()::text]
  );

create policy "Chat staff can remove their own staged Messenger images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'messenger-chat-images'
    and public.current_user_has_permission('support.chat.manage')
    and storage.foldername(name) = array['uploads', auth.uid()::text]
  );

create function public.support_chat_store_messenger_message(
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
  where m.external_message_id = p_mid;
  if found then
    if v_message.sender_role <> p_sender_role or not exists (
      select 1 from public.support_chat_threads t
      where t.id = v_message.thread_id and t.messenger_psid = p_psid
    ) then
      raise exception 'Messenger message identity does not match its conversation.';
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

revoke all on function public.support_chat_store_messenger_message(text, text, text, text, text, text, text[], uuid, text)
  from public, anon, authenticated;
grant execute on function public.support_chat_store_messenger_message(text, text, text, text, text, text, text[], uuid, text)
  to service_role;

-- Keep the previous ingress contract available during rollout.
create or replace function public.support_chat_receive_messenger(
  p_psid text, p_mid text, p_body text, p_name text, p_avatar text
)
returns void language sql set search_path = public, pg_temp as $$
  select from public.support_chat_store_messenger_message(p_psid, p_mid, p_body, p_name, p_avatar, 'customer', '{}');
$$;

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
    order by sm.created_at desc, sm.id desc
    limit 1
  ) m on true
  where (t.channel = 'messenger' and m.sender_role is not null or exists (
      select 1 from public.support_chat_messages customer_message
      where customer_message.thread_id = t.id and customer_message.sender_role = 'customer'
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

create or replace function public.support_chat_set_status(
  p_thread_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.current_user_has_permission('support.chat.manage') then
    raise exception 'You do not have permission to manage customer chats.';
  end if;
  if p_status is null or p_status not in ('open', 'resolved') then
    raise exception 'Choose a valid chat status.';
  end if;

  update public.support_chat_threads t
  set status = p_status,
      resolved_at = case when p_status = 'resolved' then now() else null end,
      resolved_by = case when p_status = 'resolved' then auth.uid() else null end
  where t.id = p_thread_id
    and (t.channel = 'messenger' or exists (
      select 1 from public.support_chat_messages customer_message
      where customer_message.thread_id = t.id and customer_message.sender_role = 'customer'
    ));
  if not found then
    raise exception 'Only conversations with a customer message can change status.';
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
