import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { inventoryAdminSchema } from '../lib/validations/commerce-admin.ts';

const branch = '00000000-0000-4000-8000-000000000001';
const variant = '00000000-0000-4000-8000-000000000002';

test('adjustment validation accepts an omitted cost or positive centavos', () => {
  const input = { branchId: branch, variantId: variant, stock: 4 };
  assert(inventoryAdminSchema.safeParse(input).success);
  assert(inventoryAdminSchema.safeParse({ ...input, unitCostMinor: 1 }).success);
  for (const unitCostMinor of [0, -1, 0.5, null, '']) {
    assert(!inventoryAdminSchema.safeParse({ ...input, unitCostMinor }).success);
  }
});

test('adjustments require positive cost for actual additions and still deduct FIFO', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$select '${branch}'::uuid$$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$select true$$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as $$select $1 = '${branch}'::uuid$$;
    create table public.order_items(id uuid primary key);
    create table public.branches(id uuid primary key);
    create table public.products(id uuid primary key, product_type text);
    create table public.product_variants(id uuid primary key, product_id uuid);
    create table public.branch_inventory(branch_id uuid, variant_id uuid, stock int, primary key(branch_id, variant_id));
    create table public.inventory_stock_batches(
      id uuid primary key default gen_random_uuid(), branch_id uuid, variant_id uuid,
      source text, received_at timestamptz, created_at timestamptz default now(),
      quantity_received int, quantity_remaining int, unit_cost_minor int, is_in_transit boolean default false
    );
    insert into public.branches values ('${branch}');
    insert into public.products values ('${variant}', 'part');
    insert into public.product_variants values ('${variant}', '${variant}');
    insert into public.branch_inventory values ('${branch}', '${variant}', 2);
    insert into public.inventory_stock_batches (branch_id, variant_id, source, quantity_received, quantity_remaining)
    values ('${branch}', '${variant}', 'opening_balance', 2, 2);
  `);
  for (const file of ['20240101000016_inventory_management_rpcs.sql',
    '20240101000067_inventory_batch_cost_tracking.sql', '20240101000190_costed_stock_adjustments.sql']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
  }
  const adjust = (stock, cost) => cost === undefined
    ? db.query('select public.save_batch_inventory($1, $2, $3)', [branch, variant, stock])
    : db.query('select public.save_batch_inventory($1, $2, $3, $4)', [branch, variant, stock, cost]);

  await adjust(2);
  for (const cost of [undefined, null, 0, -1]) {
    await assert.rejects(adjust(4, cost), /Enter a unit cost/);
  }
  const quantity = async () => (await db.query('select stock from public.branch_inventory')).rows[0].stock;
  assert.equal(await quantity(), 2);
  await adjust(4, 150);
  assert.equal(await quantity(), 4);
  await adjust(1);
  assert.equal(await quantity(), 1);
  const remaining = await db.query('select source, quantity_remaining, unit_cost_minor from public.inventory_stock_batches order by source');
  assert.deepEqual(remaining.rows, [
    { source: 'adjustment', quantity_remaining: 1, unit_cost_minor: 150 },
    { source: 'opening_balance', quantity_remaining: 0, unit_cost_minor: null },
  ]);
});
