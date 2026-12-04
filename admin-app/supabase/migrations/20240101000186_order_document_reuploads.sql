begin;

alter table public.order_documents add column reuploaded_at timestamptz;
alter table public.notifications
  drop constraint notifications_event_type_check,
  add constraint notifications_event_type_check check (event_type in (
    'new_order', 'service_request', 'technician_assignment', 'low_stock', 'out_of_stock',
    'crm_follow_up_assignment', 'order_document_reuploaded'
  ));

create function public.track_order_document_reupload()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.object_path is distinct from old.object_path then
    new.reuploaded_at := case
      when old.verification_status = 'rejected' or old.kind = 'selfie' then now()
      else null
    end;
  elsif new.verification_status <> 'pending' then
    new.reuploaded_at := null;
  end if;
  return new;
end;
$$;

create trigger order_documents_track_reupload
  before update on public.order_documents
  for each row execute function public.track_order_document_reupload();

create function public.notify_order_document_reupload()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_label text := case new.kind
    when 'identity' then 'ID' when 'selfie' then 'selfie' else 'payment proof' end;
begin
  if new.object_path is distinct from old.object_path and new.reuploaded_at is not null then
    insert into public.notifications (
      recipient_user_id, event_type, title, message, href, entity_type, entity_id, branch_id
    )
    select u.id, 'order_document_reuploaded', 'Re-uploaded ' || v_label,
      'Order ' || o.order_number || ' has a replacement ' || v_label || ' ready for review.',
      '/admin/orders?view=history&q=' || o.order_number, 'order', o.id, o.branch_id
    from public.orders o
    join public.users u on true
    join public.roles r on r.id = u.role_id
    where o.id = new.order_id and r.scope = 'staff'
      and (r.is_full_access or (
        u.branch_id = o.branch_id
        and exists (select 1 from public.role_permissions p where p.role_id = r.id and p.permission_key = 'admin.access')
        and exists (select 1 from public.role_permissions p where p.role_id = r.id and p.permission_key = 'orders.manage')
      ));
  elsif new.kind = 'identity' and old.reuploaded_at is not null
    and new.verification_status in ('approved', 'rejected') then
    update public.order_documents set reuploaded_at = null
    where order_id = new.order_id and kind = 'selfie' and reuploaded_at = old.reuploaded_at;
  end if;
  return new;
end;
$$;

create trigger order_documents_notify_reupload
  after update on public.order_documents
  for each row execute function public.notify_order_document_reupload();

-- A selfie is reviewed alongside the ID. Keep both replacements in one transaction.
create function public.replace_rejected_order_identity(p_document_id uuid, p_object_path text, p_selfie_path text)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_previous_id text;
  v_selfie public.order_documents%rowtype;
  v_metadata jsonb;
begin
  v_previous_id := public.replace_rejected_order_id(p_document_id, p_object_path);
  if p_selfie_path is null then
    return array[v_previous_id];
  end if;
  if p_selfie_path = p_object_path or p_selfie_path not like v_user::text || '/%'
    or split_part(p_selfie_path, '/', 3) <> ''
    or split_part(p_selfie_path, '/', 2) !~ '^[0-9a-f-]{36}[.](jpg|png|webp)$' then
    raise exception 'The replacement selfie is invalid.';
  end if;
  select d.* into v_selfie from public.order_documents d
  where d.order_id = (select order_id from public.order_documents where id = p_document_id)
    and d.kind = 'selfie' for update;
  if not found then raise exception 'This order has no selfie to replace.'; end if;
  select metadata into v_metadata from storage.objects
  where bucket_id = 'njet-order-documents' and name = p_selfie_path;
  if coalesce(v_metadata->>'size', '') !~ '^[0-9]{1,7}$' then
    raise exception 'Selfie must be a JPG, PNG, or WebP image up to 5 MB.';
  end if;
  if (v_metadata->>'size')::integer not between 1 and 5242880
    or coalesce(v_metadata->>'mimetype', '') not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception 'Selfie must be a JPG, PNG, or WebP image up to 5 MB.';
  end if;
  update public.order_documents
  set object_path = p_selfie_path, uploaded_by = v_user, created_at = now(),
    content_type = v_metadata->>'mimetype', file_size = (v_metadata->>'size')::integer,
    face_match_score = null
  where id = v_selfie.id;
  return array[v_previous_id, v_selfie.object_path];
end;
$$;

revoke all on function public.track_order_document_reupload(), public.notify_order_document_reupload(),
  public.replace_rejected_order_identity(uuid, text, text) from public, anon, authenticated;
grant execute on function public.replace_rejected_order_identity(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
