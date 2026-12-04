import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const order = '00000000-0000-4000-8000-000000000001';
const walkIn = '00000000-0000-4000-8000-000000000002';
const branch = '00000000-0000-4000-8000-000000000003';

test('only eligible staff can start processing, and pending orders reject staff mutations', async (t) => {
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
});
