insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('njet-historical-receipts','njet-historical-receipts',false,5242880,
  array['image/jpeg','image/png','image/webp','application/pdf']);

create function public.legacy_receipt_allowed(object_name text, writing boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_user_is_full_access()
    and (not writing or exists(select 1 from public.legacy_settings where cutoff is not null))
    and exists(select 1 from public.legacy_entries where id::text=object_name
      and public.current_user_can_access_branch(branch_id));
$$;
revoke all on function public.legacy_receipt_allowed(text,boolean) from public,anon;
grant execute on function public.legacy_receipt_allowed(text,boolean) to authenticated;

create policy legacy_receipt_upload on storage.objects for insert to authenticated
  with check (bucket_id='njet-historical-receipts' and public.legacy_receipt_allowed(name,true));
create policy legacy_receipt_read on storage.objects for select to authenticated
  using (bucket_id='njet-historical-receipts' and public.legacy_receipt_allowed(name,false));
