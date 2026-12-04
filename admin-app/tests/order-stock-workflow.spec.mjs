import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const id = (number) => '00000000-0000-4000-8000-' + String(number).padStart(12, '0');

test('release restores serialized units and cost batches, and branch handoff keeps stock and payment intact', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '${id(1)}'::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$
      select $1 = 'orders.manage' and current_setting('test.manage', true) = 'on'
    $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as $$
      select $1::text = current_setting('test.branch', true)
    $$;
    create table users(id uuid, email text);
    insert into users values ('${id(1)}','operator@example.test');
    create table audit_logs(actor_id uuid, actor_email text, action text, table_name text, record_id text,
      old_data jsonb, new_data jsonb, metadata jsonb default '{}', created_at timestamptz default now());
    create table branches(id uuid, name text, active bool);
    create table orders(id uuid, branch_id uuid, branch_name text, status text, completed_at timestamptz,
      order_number text, fulfillment text, delivery_zone_id uuid, delivery_zone_name text, payment_method text,
      payment_provider text, total_minor int, delivery_fee_minor int, reservation_due_minor int, balance_due_minor int,
      online_due_minor int, confirmed_by uuid, confirmed_at timestamptz, cancelled_by uuid, cancelled_at timestamptz,
      created_at timestamptz, updated_at timestamptz, payment_reference text default 'PAID-123');
    create table order_items(id uuid, order_id uuid, variant_id uuid, product_type text, quantity int,
      unit_cost_minor int, cost_total_minor bigint);
    create table ebike_units(id uuid, branch_id uuid, variant_id uuid, status text, order_item_id uuid,
      transfer_id uuid, unit_cost_minor int);
    create table branch_inventory(branch_id uuid, variant_id uuid, stock int);
    create table products(id uuid, product_type text);
    create table product_variants(id uuid, product_id uuid);
    create table inventory_stock_batches(id uuid default gen_random_uuid(), branch_id uuid, variant_id uuid,
      quantity_received int, quantity_remaining int, source text, received_at timestamptz, created_at timestamptz,
      unit_cost_minor int, is_in_transit bool default false);
    create table order_item_cost_allocations(id uuid default gen_random_uuid(), order_item_id uuid,
      stock_batch_id uuid, ebike_unit_id uuid, quantity int, unit_cost_minor int, status text default 'allocated');
    create table inventory_movements(branch_id uuid, variant_id uuid, quantity_delta int,
      movement_type text check (movement_type in ('adjustment','order_cancelled')), reference_id uuid, actor_id uuid);
    create table customer_releases(order_id uuid);
    create table ebike_warranty_handovers(order_id uuid);
    insert into branches values ('${id(2)}','Main',true), ('${id(3)}','Destination',true), ('${id(4)}','Inactive',false);
    insert into orders(id, branch_id, branch_name, status, confirmed_at, confirmed_by) values
      ('${id(10)}','${id(2)}','Main','confirmed',now(),'${id(1)}'),
      ('${id(11)}','${id(2)}','Main','awaiting_payment',null,null),
      ('${id(12)}','${id(2)}','Main','completed',now(),'${id(1)}'),
      ('${id(13)}','${id(2)}','Main','awaiting_confirmation',null,null),
      ('${id(14)}','${id(2)}','Main','confirmed',now(),'${id(1)}'),
      ('${id(15)}','${id(2)}','Main','cancelled',null,null);
    insert into products values ('${id(20)}','ebike'), ('${id(21)}','part');
    insert into product_variants values ('${id(30)}','${id(20)}'), ('${id(31)}','${id(21)}');
    insert into order_items values ('${id(40)}','${id(10)}','${id(30)}','ebike',1,1500,1500),
      ('${id(41)}','${id(10)}','${id(31)}','part',2,200,400),
      ('${id(42)}','${id(13)}','${id(30)}','ebike',1,1500,1500);
    insert into branch_inventory values ('${id(2)}','${id(30)}',0), ('${id(2)}','${id(31)}',2),
      ('${id(3)}','${id(30)}',5), ('${id(3)}','${id(31)}',5);
    insert into ebike_units values ('${id(50)}','${id(2)}','${id(30)}','sold','${id(40)}',null,1500),
      ('${id(51)}','${id(2)}','${id(30)}','sold','${id(42)}',null,1500);
    insert into inventory_stock_batches(id, branch_id, variant_id, quantity_received, quantity_remaining, unit_cost_minor)
      values ('${id(60)}','${id(2)}','${id(31)}',4,2,200);
    insert into order_item_cost_allocations(order_item_id, stock_batch_id, ebike_unit_id, quantity, unit_cost_minor) values
      ('${id(40)}',null,'${id(50)}',1,1500), ('${id(41)}','${id(60)}',null,2,200);
    insert into customer_releases values ('${id(14)}');
  `);
  const audit = await sql('20240101000022_commerce_audit_logging.sql');
  await db.exec(audit.slice(audit.indexOf('create or replace function'), audit.indexOf('drop trigger if exists audit_product_categories')));
  await db.exec('create trigger audit_orders_changes after update on orders for each row execute function public.log_commerce_order_audit_event()');
  const movements = await sql('20240101000014_product_media_and_serial_inventory.sql');
  await db.exec(movements.slice(movements.indexOf('create or replace function public.record_inventory_movement'),
    movements.indexOf('create or replace function public.guard_ebike_product_type')));
  await db.exec(await sql('20240101000067_inventory_batch_cost_tracking.sql'));
  await db.exec(await sql('20240101000068_order_item_inventory_cost_snapshots.sql'));
  await db.exec(await sql('20240101000164_order_reservation_release_and_branch_transfer.sql'));

  const release = (order) => db.query('select public.release_order_reservation($1)', [id(order)]);
  const move = (order, branch, reason = null) => db.query('select public.transfer_order_branch($1, $2, $3)',
    [id(order), id(branch), reason]);
  await db.exec("set role authenticated; set test.manage = 'off'");
  await assert.rejects(release(10), /not allowed to release/);
  await db.exec(`set test.manage = 'on'; set test.branch = '${id(3)}'`);
  await assert.rejects(release(10), /not allowed to manage this branch/);
  await db.exec(`set test.branch = '${id(2)}'`);
  await assert.rejects(move(10, 3), /Release reserved stock first/);
  await assert.rejects(move(13, 3), /Release reserved stock first/);
  await assert.rejects(move(11, 2), /different active destination/);
  await assert.rejects(move(11, 4), /different active destination/);
  await assert.rejects(move(11, 3, 'x'.repeat(501)), /500 characters/);
  await assert.rejects(release(14), /awaiting release/);
  for (const order of [12, 15]) {
    await assert.rejects(release(order), /awaiting release/);
    await assert.rejects(move(order, 3), /active orders awaiting release/);
  }
  await release(10);
  await assert.rejects(release(10), /Only confirmed orders/);
  const choices = await db.query('select * from public.list_order_transfer_branches($1)', [id(10)]);
  assert.deepEqual(choices.rows, [{ id: id(3), name: 'Destination' }]);
  await move(10, 3, '  Cross-branch processing  ');
  await assert.rejects(move(10, 2), /not allowed to manage this branch/);
  await move(11, 3);
  await db.exec('reset role');

  assert.deepEqual((await db.query('select status, branch_id, branch_name, confirmed_at, confirmed_by, payment_reference from orders where id = $1', [id(10)])).rows, [{
    status: 'awaiting_confirmation', branch_id: id(3), branch_name: 'Destination', confirmed_at: null,
    confirmed_by: null, payment_reference: 'PAID-123',
  }]);
  assert.equal((await db.query('select status from orders where id = $1', [id(11)])).rows[0].status, 'awaiting_payment');
  assert.deepEqual((await db.query('select status, order_item_id, branch_id from ebike_units where id = $1', [id(50)])).rows,
    [{ status: 'in_stock', order_item_id: null, branch_id: id(2) }]);
  assert.deepEqual((await db.query('select stock from branch_inventory order by branch_id, variant_id')).rows.map(({ stock }) => stock), [1, 4, 5, 5]);
  assert.equal((await db.query('select quantity_remaining from inventory_stock_batches')).rows[0].quantity_remaining, 4);
  assert.deepEqual((await db.query('select distinct status from order_item_cost_allocations')).rows, [{ status: 'released' }]);
  assert.deepEqual((await db.query('select distinct movement_type, reference_id from inventory_movements')).rows,
    [{ movement_type: 'order_reservation_released', reference_id: id(10) }]);
  const logs = (await db.query('select actor_id, old_data, new_data, metadata, created_at from audit_logs where record_id = $1', [id(10)])).rows;
  assert.deepEqual(logs.map(({ metadata }) => metadata),
    [{ event: 'order_reservation_released' }, { event: 'order_branch_transferred', reason: 'Cross-branch processing' }]);
  assert.ok(logs.every((entry) => entry.actor_id === id(1) && entry.created_at));
  assert.equal(logs[1].old_data.branch_name, 'Main');
  assert.equal(logs[1].new_data.branch_name, 'Destination');

  await db.exec(`
    alter table users add primary key (id);
    alter table branches add primary key (id);
    alter table product_variants add primary key (id);
    alter table ebike_units add primary key (id);
    alter table branch_inventory add primary key (branch_id, variant_id);
    alter table ebike_units drop column transfer_id;
    create or replace function public.current_user_has_permission(text) returns boolean language sql as $$
      select $1 in ('products.manage','products.read','orders.manage') and current_setting('test.manage', true) = 'on'
    $$;
  `);
  await db.exec(await sql('20240101000015_branch_transfer_schema.sql'));
  await db.exec(await sql('20240101000017_branch_transfer_rpcs.sql'));
  await db.query(`
    insert into branch_transfers (id, source_branch_id, destination_branch_id, status, dispatched_by, received_by, received_at)
    values ($1,$2,$3,'received',$4,$4,now())
  `, [id(70), id(3), id(2), id(1)]);
  await db.query('insert into branch_transfer_items (id, transfer_id, variant_id, quantity) values ($1,$2,$3,1)',
    [id(71), id(70), id(30)]);
  await db.query('insert into branch_transfer_units values ($1,$2)', [id(71), id(50)]);

  const dispatch = (source, destination) => db.query(
    'select public.dispatch_branch_transfer($1,$2,$3,null) as id',
    [id(source), id(destination), JSON.stringify([{ variant_id: id(30), quantity: 1, unit_ids: [id(50)] }])],
  ).then(({ rows }) => rows[0].id);
  const receive = (transferId) => db.query('select public.receive_branch_transfer($1)', [transferId]);

  await db.exec('set role authenticated');
  await assert.rejects(dispatch(2, 3), { code: '23505', constraint: 'branch_transfer_units_unit_id_key' });
  await db.exec('reset role');
  assert.equal((await db.query('select count(*)::int as count from branch_transfers')).rows[0].count, 1);
  assert.deepEqual((await db.query('select status, transfer_id from ebike_units where id = $1', [id(50)])).rows,
    [{ status: 'in_stock', transfer_id: null }]);

  await db.exec(await sql('20240101000165_repeat_serialized_branch_transfers.sql'));
  await db.exec('set role authenticated');
  const outbound = await dispatch(2, 3);
  await assert.rejects(dispatch(3, 2), /no longer available at the source/);
  await receive(outbound);
  const inbound = await dispatch(3, 2);
  await receive(inbound);
  await db.exec('reset role');
  assert.deepEqual((await db.query('select branch_id, status, order_item_id, transfer_id from ebike_units where id = $1', [id(50)])).rows,
    [{ branch_id: id(2), status: 'in_stock', order_item_id: null, transfer_id: null }]);
  assert.equal((await db.query('select count(*)::int as count from branch_transfer_units where unit_id = $1', [id(50)])).rows[0].count, 3);
  await assert.rejects(db.query('insert into branch_transfer_units values ($1,$2)', [id(71), id(50)]),
    { code: '23505', constraint: 'branch_transfer_units_pkey' });});