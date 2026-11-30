begin;

alter table public.order_documents
  add column verification_status text not null default 'pending'
    check (verification_status in ('pending', 'approved', 'rejected')),
  add column rejection_reason text,
  add constraint order_documents_rejection_reason_check check (
    case when verification_status = 'rejected' then
      rejection_reason is not null and char_length(btrim(rejection_reason)) between 3 and 1500
    else rejection_reason is null end
  );

-- Existing confirmed and completed orders have already passed the prior review.
update public.order_documents d set verification_status = 'approved'
from public.orders o where o.id = d.order_id and o.status in ('confirmed', 'completed');

create function public.reset_order_document_review()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.verification_status = 'approved' or new.object_path = old.object_path then
    raise exception 'Upload a new file to replace an unapproved document.';
  end if;
  new.verification_status := 'pending';
  new.rejection_reason := null;
  return new;
end;
$$;

create trigger order_documents_reset_review
  before update of object_path on public.order_documents
  for each row execute function public.reset_order_document_review();

create function public.guard_order_document_confirmation()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.order_source <> 'online' or new.status <> 'confirmed' or old.status = new.status then
    return new;
  end if;
  if not coalesce(public.current_user_can_access_branch(new.branch_id), false) then
    raise exception 'You are not allowed to manage this branch order.';
  end if;
  if exists (select 1 from public.order_items where order_id = new.id and product_type = 'ebike')
    and (not exists (select 1 from public.order_documents where order_id = new.id and kind = 'identity')
      or exists (select 1 from public.order_documents where order_id = new.id and kind = 'identity' and verification_status <> 'approved')) then
    raise exception 'Approve all required ID documents before confirming.';
  end if;
  if (new.payment_method = 'online' or new.home_credit_downpayment_due_minor > 0)
    and not exists (select 1 from public.order_documents where order_id = new.id and kind = 'payment_proof' and verification_status = 'approved') then
    raise exception 'Approve payment proof before confirming.';
  end if;
  return new;
end;
$$;

create trigger orders_guard_document_confirmation
  before update of status on public.orders
  for each row execute function public.guard_order_document_confirmation();

create function public.review_order_document(
  p_document_id uuid, p_uploaded_at timestamptz, p_status text, p_reason text
)
returns table (order_id uuid, document_kind text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_kind text;
begin
  if auth.uid() is null or not coalesce(public.current_user_has_permission('orders.manage'), false) then
    raise exception 'You are not allowed to review order documents.';
  end if;
  p_reason := regexp_replace(p_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  if p_status is null or p_status not in ('approved', 'rejected')
    or (p_status = 'rejected' and (p_reason is null or char_length(p_reason) not between 3 and 1500)) then
    raise exception 'Enter a valid document decision and rejection reason.';
  end if;
  select o.* into v_order from public.orders o
    join public.order_documents d on d.order_id = o.id
    where d.id = p_document_id and public.current_user_can_access_branch(o.branch_id)
    for update of o;
  if not found or v_order.status not in ('awaiting_payment', 'awaiting_confirmation') then
    raise exception 'This document is unavailable for review.';
  end if;
  update public.order_documents d
  set verification_status = p_status,
      rejection_reason = case when p_status = 'rejected' then p_reason end
  where d.id = p_document_id and d.created_at = p_uploaded_at
    and d.verification_status <> p_status
  returning d.kind into v_kind;
  if not found then
    raise exception 'This document changed or was already reviewed. Refresh the order and try again.';
  end if;
  return query select v_order.id, v_kind;
end;
$$;

create function public.replace_rejected_order_id(p_document_id uuid, p_object_path text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_order public.orders%rowtype;
  v_metadata jsonb;
  v_previous text;
begin
  if v_user is null or not coalesce(public.current_user_has_permission('storefront.access'), false) then
    raise exception 'Sign in to replace your ID.';
  end if;
  select o.* into v_order from public.orders o
    join public.order_documents d on d.order_id = o.id
    where d.id = p_document_id and o.customer_id = v_user
    for update of o;
  if not found or v_order.status not in ('awaiting_payment', 'awaiting_confirmation') then
    raise exception 'This order is not accepting ID replacements.';
  end if;
  select d.object_path into v_previous from public.order_documents d
    where d.id = p_document_id and d.kind = 'identity' and d.verification_status = 'rejected';
  if not found then raise exception 'This ID is no longer awaiting replacement.'; end if;
  if p_object_path is null or p_object_path not like v_user::text || '/%'
    or split_part(p_object_path, '/', 3) <> ''
    or split_part(p_object_path, '/', 2) !~ '^[0-9a-f-]{36}\.(jpg|png|webp)$' then
    raise exception 'The uploaded ID is invalid.';
  end if;
  select metadata into v_metadata from storage.objects
    where bucket_id = 'njet-order-documents' and name = p_object_path;
  if coalesce(v_metadata->>'size', '') !~ '^[0-9]{1,7}$'
    or (v_metadata->>'size')::integer not between 1 and 5242880
    or coalesce(v_metadata->>'mimetype', '') not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception 'ID must be a JPG, PNG, or WebP image up to 5 MB.';
  end if;
  update public.order_documents
  set object_path = p_object_path, uploaded_by = v_user, created_at = now(),
      content_type = v_metadata->>'mimetype', file_size = (v_metadata->>'size')::integer
  where id = p_document_id;
  update public.orders set updated_at = now() where id = v_order.id;
  return v_previous;
end;
$$;

create function public.order_document_rejection_email(p_document_id uuid, p_uploaded_at timestamptz, p_reason text)
returns table (email text, order_id uuid, order_number text, document_kind text, rejection_reason text)
language sql stable security definer set search_path = '' as $$
  select u.email::text, o.id, o.order_number, d.kind, d.rejection_reason
  from public.order_documents d
  join public.orders o on o.id = d.order_id
  join auth.users u on u.id = o.customer_id
  where d.id = p_document_id and d.created_at = p_uploaded_at
    and d.verification_status = 'rejected' and d.rejection_reason = p_reason
    and o.status in ('awaiting_payment', 'awaiting_confirmation')
    and u.email_confirmed_at is not null and nullif(u.email, '') is not null;
$$;

revoke all on function public.review_order_document(uuid, timestamptz, text, text),
  public.replace_rejected_order_id(uuid, text) from public, anon;
grant execute on function public.review_order_document(uuid, timestamptz, text, text),
  public.replace_rejected_order_id(uuid, text) to authenticated;
revoke all on function public.order_document_rejection_email(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.order_document_rejection_email(uuid, timestamptz, text) to service_role;

notify pgrst, 'reload schema';
commit;
