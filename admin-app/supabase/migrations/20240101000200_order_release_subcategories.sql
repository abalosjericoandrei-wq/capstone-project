begin;

-- Order managers may release units without permission to browse the catalog.
create function public.list_order_release_subcategories(p_order_ids uuid[])
returns table (order_item_id uuid, subcategory text)
language sql stable security definer set search_path = ''
as $$
  select i.id, s.name
  from public.orders o
  join public.order_items i on i.order_id = o.id and i.product_type = 'ebike'
  join public.product_variants v on v.id = i.variant_id
  join public.products p on p.id = v.product_id
  join public.product_subcategories s on s.id = p.subcategory_id and s.category_id = p.category_id
  where auth.uid() is not null
    and public.current_user_has_permission('orders.manage')
    and public.current_user_can_access_branch(o.branch_id)
    and o.status = 'confirmed'
    and cardinality(p_order_ids) between 1 and 50
    and o.id = any(p_order_ids);
$$;

revoke all on function public.list_order_release_subcategories(uuid[]) from public, anon;
grant execute on function public.list_order_release_subcategories(uuid[]) to authenticated;

notify pgrst, 'reload schema';
commit;
