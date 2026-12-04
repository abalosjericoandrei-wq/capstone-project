begin;

-- Use a security-definer lookup so a hidden order_documents row is not
-- mistaken for an unattached upload when Storage applies its policies.
create function public.is_linked_checkout_identity_file(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.order_documents
    where object_path = p_path and kind in ('identity', 'selfie')
  );
$$;

revoke all on function public.is_linked_checkout_identity_file(text) from public, anon;
grant execute on function public.is_linked_checkout_identity_file(text) to authenticated;

-- The existing permissive policy and order RLS still determine which orders
-- staff can read. Unlinked uploads retain owner access for upload rollback.
create policy "Only authorized staff can read submitted identity images"
on storage.objects as restrictive for select to authenticated
using (
  bucket_id <> 'njet-order-documents'
  or not public.is_linked_checkout_identity_file(name)
  or (
    public.current_user_has_permission('admin.access')
    and public.current_user_has_permission('orders.read')
    and exists (select 1 from public.order_documents d where d.object_path = name)
  )
);

commit;
