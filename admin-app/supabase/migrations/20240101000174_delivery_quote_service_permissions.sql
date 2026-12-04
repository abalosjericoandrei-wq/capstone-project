begin;

-- The quote action reads public catalog identifiers and pricing through the server-only client.
grant select (id, product_id, active) on public.product_variants to service_role;
grant select (id, product_type, active) on public.products to service_role;
grant select on public.delivery_pricing to service_role;
grant select (name, latitude, longitude, is_active) on public.delivery_gateways to service_role;

notify pgrst, 'reload schema';
commit;
