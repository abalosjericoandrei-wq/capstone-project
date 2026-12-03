begin;
do $migration$
declare
  body text := pg_get_functiondef(
    'public.storefront_catalog_page(text,text,text,boolean,text,integer,integer,text,text,uuid)'::regprocedure
  );
  old_filter text := 'where (p_branch_id is null and not coalesce(p_in_stock, false)) or available';
begin
  if strpos(body, old_filter) = 0 then
    raise exception 'Could not locate the storefront catalog branch filter.';
  end if;
  execute replace(body, old_filter, $filter$where (not coalesce(p_in_stock, false) or available)
      and (p_branch_id is null or available or exists (
        select 1 from public.product_variants v
        join public.branches b on b.id = p_branch_id and b.active
        where v.product_id = availability.id and v.active
          and (
            exists (select 1 from public.branch_inventory i where i.variant_id = v.id and i.branch_id = b.id)
            or (availability.product_type = 'ebike' and exists (
              select 1 from public.ebike_units u where u.variant_id = v.id and u.branch_id = b.id
            ))
          )
      ))$filter$);
end;
$migration$;
notify pgrst, 'reload schema';
commit;
