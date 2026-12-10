begin;

drop function public.admin_product_reviews(integer, integer);

create function public.admin_product_reviews(
  p_limit integer,
  p_offset integer,
  p_status text default 'pending'
)
returns table (
  review_id uuid, product_id uuid, product_name text, rating smallint,
  comment text, created_at timestamptz, reviewed_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.current_user_has_permission('product_reviews.moderate') then
    raise exception 'You do not have permission to moderate product reviews.';
  end if;
  if p_limit is null or p_limit not between 1 and 50
    or p_offset is null or p_offset not between 0 and 10000
    or p_status is null or p_status not in ('pending', 'published', 'rejected') then
    raise exception 'Choose a valid review page.';
  end if;

  return query
  select r.id, r.product_id, p.name, r.rating, r.comment, r.created_at, r.reviewed_at
  from public.product_reviews r
  join public.products p on p.id = r.product_id
  where r.status = p_status
  order by r.created_at desc, r.id desc
  limit p_limit offset p_offset;
end;
$$;

drop function public.moderate_product_review(uuid, text);

create function public.moderate_product_review(
  p_review_id uuid,
  p_status text,
  p_expected_status text default 'pending'
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.current_user_has_permission('product_reviews.moderate') then
    raise exception 'You do not have permission to moderate product reviews.';
  end if;
  if p_status is null or p_status not in ('published', 'rejected')
    or p_expected_status is null or p_expected_status not in ('pending', 'published', 'rejected')
    or p_status = p_expected_status then
    raise exception 'Choose a valid review decision.';
  end if;

  update public.product_reviews
  set status = p_status, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
  where id = p_review_id and status = p_expected_status;
  if not found then
    raise exception 'This review changed. Refresh the list and try again.';
  end if;
end;
$$;

revoke all on function public.admin_product_reviews(integer, integer, text),
  public.moderate_product_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_product_reviews(integer, integer, text),
  public.moderate_product_review(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
