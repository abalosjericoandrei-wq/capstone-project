begin;

create policy "Storefront visitors receive discount invalidations"
  on realtime.messages for select to anon, authenticated
  using (extension = 'broadcast' and realtime.topic() = 'storefront:discounts');

-- The shared topic carries no rows, codes, customer details or redemption identifiers.
create function public.broadcast_product_discount_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'product_discount_redemptions' and tg_op = 'UPDATE' then
    if (old.status = 'released') = (new.status = 'released') then
      return null;
    end if;
  end if;
  perform realtime.send('{}'::jsonb, 'discounts_changed', 'storefront:discounts', true);
  return null;
end;
$$;

revoke all on function public.broadcast_product_discount_change() from public, anon, authenticated;

create trigger product_discounts_invalidate
  after insert or update or delete on public.product_discounts
  for each statement execute function public.broadcast_product_discount_change();
create trigger product_discount_targets_invalidate
  after insert or update or delete on public.product_discount_targets
  for each statement execute function public.broadcast_product_discount_change();
create trigger product_discount_redemptions_invalidate
  after insert or update or delete on public.product_discount_redemptions
  for each row execute function public.broadcast_product_discount_change();

create function public.storefront_discount_next_change()
returns double precision language sql stable security definer set search_path = ''
as $$
  select extract(epoch from (min(boundary.at) - now()))::double precision * 1000
  from public.product_discounts d
  cross join lateral (values (d.starts_at), (d.ends_at)) boundary(at)
  where d.active and d.coupon_code is null and boundary.at > now();
$$;

create function public.preview_storefront_coupon(p_items jsonb, p_coupon_code text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(q), '[]'::jsonb)
      from public.preview_product_discount_cart(p_items, p_coupon_code, 'storefront', null) q),
    'expiresInMs', (select extract(epoch from (d.ends_at - now()))::double precision * 1000
      from public.product_discounts d
      where d.coupon_code = upper(btrim(p_coupon_code)))
  );
$$;

revoke all on function public.storefront_discount_next_change(), public.preview_storefront_coupon(jsonb, text)
  from public, anon, authenticated;
grant execute on function public.storefront_discount_next_change() to anon, authenticated;
grant execute on function public.preview_storefront_coupon(jsonb, text) to authenticated;
notify pgrst, 'reload schema';
commit;
