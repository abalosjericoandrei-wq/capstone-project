begin;

do $migration$
declare
  body text := replace(pg_get_functiondef(
    'public.storefront_catalog_page(text,text,text,boolean,text,integer,integer,text,text,uuid)'::regprocedure
  ), chr(13), '');
  score_columns text := 'select p.*, prices.starting_price';
  scores_join text := ') prices on true';
  featured_order text := 'order by case when p_sort = ''featured'' then p.available end desc nulls last,';
begin
  if strpos(body, score_columns) = 0 or strpos(body, scores_join) = 0
    or strpos(body, featured_order) = 0 then
    raise exception 'Could not locate the storefront catalog ranking.';
  end if;

  body := replace(body, 'p_sort = ''featured'' or p_branch_id',
    'p_sort in (''featured'', ''top-rated'') or p_branch_id');
  body := replace(body, score_columns,
    'select p.*, prices.starting_price, scores.average_rating, scores.review_count');
  body := replace(body, scores_join, $join$) prices on true
    left join lateral (
      select round(avg(r.rating)::numeric, 1) as average_rating, count(*) as review_count
      from public.product_reviews r
      where p_sort = 'top-rated' and r.product_id = p.id and r.status = 'published'
    ) scores on true$join$);
  body := replace(body, featured_order, $order$order by
        case when p_sort = 'top-rated' then p.average_rating end desc nulls last,
        case when p_sort = 'top-rated' then p.review_count end desc nulls last,
        case when p_sort in ('featured', 'top-rated') then p.available end desc nulls last,$order$);
  execute body;
end;
$migration$;

notify pgrst, 'reload schema';
commit;
