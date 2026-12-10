begin;

-- Keep FIFO, movement logging, and order/transfer batch handling in the existing trigger.
create function public.require_adjustment_batch_cost()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source = 'adjustment'
    and coalesce(nullif(current_setting('njet.inventory_type', true), ''), 'adjustment') = 'adjustment'
  then
    new.unit_cost_minor := nullif(current_setting('njet.adjustment_unit_cost_minor', true), '')::integer;
    if new.unit_cost_minor is null or new.unit_cost_minor < 1 then
      raise exception 'Enter a unit cost of at least PHP 0.01 when adding stock.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.require_adjustment_batch_cost() from public, anon, authenticated;

create trigger inventory_stock_batches_require_adjustment_cost
  before insert on public.inventory_stock_batches
  for each row execute function public.require_adjustment_batch_cost();

drop function public.save_batch_inventory(uuid, uuid, integer);

create function public.save_batch_inventory(
  p_branch_id uuid,
  p_variant_id uuid,
  p_stock integer,
  p_unit_cost_minor integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product_type text;
begin
  if auth.uid() is null or not public.current_user_has_permission('products.manage') then
    raise exception 'You are not allowed to manage inventory.';
  end if;
  if p_stock is null or p_stock not between 0 and 1000000 then
    raise exception 'Stock must be between 0 and 1,000,000.';
  end if;
  if not public.current_user_can_access_branch(p_branch_id)
    or not exists (select 1 from public.branches where id = p_branch_id) then
    raise exception 'Choose a branch you can access.';
  end if;
  select p.product_type into v_product_type
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.id = p_variant_id
  for update of v;
  if not found then
    raise exception 'Choose a valid product variant.';
  end if;
  if v_product_type = 'ebike' then
    raise exception 'E-bike inventory must be entered with serial and motor numbers.';
  end if;

  perform set_config('njet.inventory_type', 'adjustment', true);
  perform set_config('njet.inventory_reference', '', true);
  perform set_config('njet.adjustment_unit_cost_minor', coalesce(p_unit_cost_minor::text, ''), true);
  -- The batch trigger checks the actual delta after the stock row is locked by the upsert.
  insert into public.branch_inventory (branch_id, variant_id, stock)
  values (p_branch_id, p_variant_id, p_stock)
  on conflict (branch_id, variant_id) do update set stock = excluded.stock;
  perform set_config('njet.adjustment_unit_cost_minor', '', true);
end;
$$;

revoke all on function public.save_batch_inventory(uuid, uuid, integer, integer) from public, anon;
grant execute on function public.save_batch_inventory(uuid, uuid, integer, integer) to authenticated;

notify pgrst, 'reload schema';
commit;
