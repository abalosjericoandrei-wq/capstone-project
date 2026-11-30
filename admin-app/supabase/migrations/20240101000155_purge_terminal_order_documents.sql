begin;

create table public.order_document_cleanup (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  object_path text not null unique,
  next_attempt_at timestamptz not null default now()
);
create index order_document_cleanup_due_idx on public.order_document_cleanup (next_attempt_at, id);
alter table public.order_document_cleanup enable row level security;
revoke all on public.order_document_cleanup from public, anon, authenticated;
grant select, delete on public.order_document_cleanup to service_role;

create function public.queue_terminal_order_document_cleanup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelled', 'expired') and old.status is distinct from new.status then
    with removed as (
      delete from public.order_documents where order_id = new.id
      returning order_id, object_path
    )
    insert into public.order_document_cleanup (order_id, object_path)
      select order_id, object_path from removed
    on conflict (object_path) do nothing;
  end if;
  return new;
end;
$$;

create trigger orders_queue_private_document_cleanup
  after update of status on public.orders
  for each row execute function public.queue_terminal_order_document_cleanup();

-- Do not relink files awaiting deletion, including uploads validated before a
-- concurrent cancellation released the existing unique path constraint.
create function public.guard_pending_order_document_cleanup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.order_document_cleanup where object_path = new.object_path)
    or not exists (
      select 1 from storage.objects
      where bucket_id = 'njet-order-documents' and name = new.object_path
    ) then
    raise exception 'This private document is unavailable. Upload a new file.';
  end if;
  return new;
end;
$$;

create trigger order_documents_guard_pending_cleanup
  after insert or update of object_path on public.order_documents
  for each row execute function public.guard_pending_order_document_cleanup();

-- Hide queued documents from existing authenticated Storage reads while
-- physical deletion is pending.
create function public.order_document_pending_cleanup(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.order_document_cleanup where object_path = p_path);
$$;

revoke all on function public.order_document_pending_cleanup(text) from public, anon;
grant execute on function public.order_document_pending_cleanup(text) to authenticated;

create policy "Hide private order files queued for deletion"
on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'njet-order-documents' or not public.order_document_pending_cleanup(name));

with removed as (
  delete from public.order_documents d using public.orders o
  where d.order_id = o.id and o.status in ('cancelled', 'expired')
  returning d.order_id, d.object_path
)
insert into public.order_document_cleanup (order_id, object_path)
  select order_id, object_path from removed
on conflict (object_path) do nothing;

create function public.claim_order_document_cleanup(p_order_id uuid default null)
returns table (id uuid, object_path text)
language sql security definer set search_path = '' as $$
  with batch as (
    select q.id from public.order_document_cleanup q
    where q.next_attempt_at <= now() and (p_order_id is null or q.order_id = p_order_id)
    order by q.next_attempt_at, q.id
    limit 20 for update skip locked
  )
  update public.order_document_cleanup q
  set next_attempt_at = now() + interval '2 minutes'
  from batch where q.id = batch.id
  returning q.id, q.object_path;
$$;

revoke all on function public.queue_terminal_order_document_cleanup(),
  public.guard_pending_order_document_cleanup(), public.claim_order_document_cleanup(uuid)
  from public, anon, authenticated;
grant execute on function public.claim_order_document_cleanup(uuid) to service_role;

-- Schedule the server-side Storage API worker. Secrets are set per deployment.
create extension if not exists pg_net with schema extensions;
select cron.schedule('purge-terminal-order-documents', '* * * * *', $job$
  select net.http_post(
    url := rtrim(config.origin, '/') || '/api/internal/order-document-cleanup',
    headers := jsonb_build_object('Authorization', 'Bearer ' || config.secret),
    timeout_milliseconds := 30000
  )
  from (
    select
      (select decrypted_secret from vault.decrypted_secrets
        where name = 'order_document_cleanup_origin' order by updated_at desc limit 1) as origin,
      (select decrypted_secret from vault.decrypted_secrets
        where name = 'order_document_cleanup_secret' order by updated_at desc limit 1) as secret
  ) config
  where nullif(config.origin, '') is not null and nullif(config.secret, '') is not null
    and exists (select 1 from public.order_document_cleanup where next_attempt_at <= now());
$job$);

notify pgrst, 'reload schema';
commit;
