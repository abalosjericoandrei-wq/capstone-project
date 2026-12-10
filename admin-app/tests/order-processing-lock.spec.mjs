import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const order = '00000000-0000-4000-8000-000000000001';
const walkIn = '00000000-0000-4000-8000-000000000002';
const branch = '00000000-0000-4000-8000-000000000003';

test('queue migration removes the manual start gate and scopes Home Credit completion by branch', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select current_setting('test.manage', true) = 'yes' $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as
      $$ select $1::text = current_setting('test.branch', true) $$;
    create table orders (
      id uuid primary key, branch_id uuid, order_source text, status text,
      phone_verification_status text, payment_expires_at timestamptz, created_at timestamptz default now(),
      total_minor integer not null default 1000
    );
    create table order_documents (order_id uuid, object_path text, verification_status text);
    create table order_payment_transactions (order_id uuid, source_event text, transaction_type text, amount_minor integer);
    insert into orders values
      ('${order}', '${branch}', 'online', 'awaiting_confirmation', 'manual_pending', null),
      ('${walkIn}', '${branch}', 'walk_in', 'awaiting_confirmation', 'not_required', null);
    insert into order_documents values ('${order}', 'original', 'rejected');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000187_order_processing_queue.sql', import.meta.url), 'utf8'));
  const start = () => db.query('select start_order_processing($1)', [order]);
  const review = () => db.query("update order_documents set verification_status = 'approved' where order_id = $1", [order]);
  const confirm = (id = order) => db.query("update orders set status = 'confirmed' where id = $1", [id]);
  const collect = (source = null) => db.query("insert into order_payment_transactions values ($1, $2, 'collection', 100)", [order, source]);

  await assert.rejects(start(), /not allowed/);
  await db.query("select set_config('test.uid', $1, false), set_config('test.manage', 'yes', false)", [order]);
  await assert.rejects(start(), /unavailable/);
  await db.query("select set_config('test.branch', $1, false)", [branch]);
  await assert.rejects(review(), /Start processing/);
  await assert.rejects(confirm(), /Start processing/);
  await assert.rejects(collect(), /Start processing/);
  await assert.rejects(db.query("update orders set phone_verification_status = 'manual_verified' where id = $1", [order]), /Start processing/);
  await db.query("update order_documents set object_path = 'replacement', verification_status = 'pending' where order_id = $1", [order]);
  await collect('automated_checkout');
  await confirm(walkIn);

  await start();
  const started = async () => (await db.query('select processing_started_at from orders where id = $1', [order])).rows[0].processing_started_at;
  const first = await started();
  assert.ok(first);
  await start();
  assert.deepEqual(await started(), first);
  await review();
  await collect();
  assert.equal(Number((await db.query('select order_remaining_collection_minor($1) as balance', [order])).rows[0].balance), 800);
  await confirm();
  await assert.rejects(start(), /unavailable/);

  const unstarted = '00000000-0000-4000-8000-000000000004';
  await db.exec(`
    alter table orders add column payment_method text;
    alter table orders add column updated_at timestamptz default now();
    alter table orders add column sales_agent_id uuid;
    create table order_items (id uuid primary key, order_id uuid, product_type text, variant_id uuid);
    create table ebike_units (
      id uuid primary key, variant_id uuid, branch_id uuid, order_item_id uuid, transfer_id uuid,
      status text, serial_number text, motor_number text
    );
    insert into order_items values ('${walkIn}', '${walkIn}', 'ebike', '${branch}');
    insert into ebike_units values ('${walkIn}', '${branch}', '${branch}', null, null, 'in_stock', 'SERIAL-01', 'MOTOR-01');
    insert into orders (id, branch_id, order_source, status, phone_verification_status, payment_method)
    values ('${unstarted}', '${branch}', 'online', 'awaiting_confirmation', 'manual_pending', 'cash');
    insert into order_documents values ('${unstarted}', 'original', 'pending');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000061_order_completion_timestamp.sql', import.meta.url), 'utf8'));
  const originalHomeCredit = await readFile(new URL('../supabase/migrations/20240101000038_home_credit_processing_details.sql', import.meta.url), 'utf8');
  await db.exec(originalHomeCredit.slice(
    originalHomeCredit.indexOf('create or replace function public.complete_commerce_order_with_home_credit('),
    originalHomeCredit.indexOf('create or replace function public.create_walk_in_home_credit_sale('),
  ));
  const unitListing = await readFile(new URL('../supabase/migrations/20240101000163_reassign_order_physical_units.sql', import.meta.url), 'utf8');
  await db.exec(unitListing.slice(
    unitListing.indexOf('create or replace function public.list_order_physical_units('),
    unitListing.indexOf('create function public.reassign_order_physical_units('),
  ));
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000198_simplify_order_queue.sql', import.meta.url), 'utf8'));

  await db.query("update order_documents set verification_status = 'approved' where order_id = $1", [unstarted]);
  await db.query("update orders set phone_verification_status = 'manual_verified' where id = $1", [unstarted]);
  await db.query("insert into order_payment_transactions values ($1, null, 'collection', 100)", [unstarted]);
  await confirm(unstarted);
  const { rows: [updated] } = await db.query('select status, processing_started_at from orders where id = $1', [unstarted]);
  assert.deepEqual(updated, { status: 'confirmed', processing_started_at: null });
  assert.deepEqual(await started(), first);

  await db.query("update orders set payment_method = 'home_credit' where id = $1", [unstarted]);
  const completeHomeCredit = () => db.query(
    "select complete_commerce_order_with_home_credit($1, 'HC-001', 100, 12, 100)", [unstarted],
  );
  await db.query("select set_config('test.branch', $1, false)", [walkIn]);
  await assert.rejects(completeHomeCredit(), /not allowed to manage this branch order/);
  await db.query("select set_config('test.branch', $1, false), set_config('test.manage', 'no', false)", [branch]);
  await assert.rejects(completeHomeCredit(), /not allowed to complete orders/);
  await db.exec("select set_config('test.manage', 'yes', false)");
  await completeHomeCredit();
  const { rows: [completed] } = await db.query('select status, completed_at from orders where id = $1', [unstarted]);
  assert.equal(completed.status, 'completed');
  assert.ok(completed.completed_at);

  await db.query("update orders set status = 'awaiting_confirmation' where id = $1", [walkIn]);
  const availableUnits = (includeAvailable) => db.query(
    'select id, assigned from list_order_physical_units(array[$1]::uuid[], $2)', [walkIn, includeAvailable],
  );
  assert.deepEqual((await availableUnits(true)).rows, [{ id: walkIn, assigned: false }]);
  assert.deepEqual((await availableUnits(false)).rows, []);
  await db.query("select set_config('test.branch', $1, false)", [unstarted]);
  assert.deepEqual((await availableUnits(true)).rows, []);
});
