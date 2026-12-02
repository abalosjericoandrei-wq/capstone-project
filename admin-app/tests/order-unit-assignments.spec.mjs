import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = (name) => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const uuid = (number) => '00000000-0000-4000-8000-' + String(number).padStart(12, '0');

test('confirmation reserves only selected units and rolls back on stock or document failure', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '${uuid(1)}'::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$
      select $1 = 'orders.read' or coalesce(current_setting('test.manage', true) = 'on', false)
    $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as $$
      select $1 = '${uuid(2)}'::uuid
    $$;
    create table orders (
      id uuid primary key, branch_id uuid, status text default 'awaiting_confirmation',
      order_source text default 'online', payment_method text default 'online',
      home_credit_downpayment_due_minor int default 0, confirmed_by uuid, confirmed_at timestamptz
    );
    create table order_items (id uuid primary key, order_id uuid, variant_id uuid, product_type text, quantity int);
    create table order_documents (order_id uuid, kind text, verification_status text);
    create table branch_inventory (branch_id uuid, variant_id uuid, stock int, primary key (branch_id, variant_id));
    create table ebike_units (
      id uuid primary key, branch_id uuid, variant_id uuid, status text default 'in_stock',
      serial_number text, motor_number text, order_item_id uuid, transfer_id uuid, created_at timestamptz default now()
    );
    create function public.confirm_commerce_order(p_order_id uuid) returns void language sql as $$ select $$;
    revoke all on function public.confirm_commerce_order(uuid) from public, anon;
    grant execute on function public.confirm_commerce_order(uuid) to authenticated;
    insert into orders(id, branch_id) values ('${uuid(10)}', '${uuid(2)}'), ('${uuid(11)}', '${uuid(2)}'),
      ('${uuid(12)}', '${uuid(3)}'), ('${uuid(13)}', '${uuid(2)}');
    update orders set order_source = 'walk_in' where id = '${uuid(13)}';
    insert into order_items values
      ('${uuid(20)}','${uuid(10)}','${uuid(4)}','ebike',2),
      ('${uuid(21)}','${uuid(11)}','${uuid(4)}','ebike',1),
      ('${uuid(22)}','${uuid(12)}','${uuid(4)}','ebike',1),
      ('${uuid(23)}','${uuid(13)}','${uuid(4)}','ebike',1);
    insert into branch_inventory values ('${uuid(2)}','${uuid(4)}',3);
    insert into ebike_units (id, branch_id, variant_id, serial_number, motor_number) values
      ('${uuid(30)}','${uuid(2)}','${uuid(4)}','SN30','M30'),
      ('${uuid(31)}','${uuid(2)}','${uuid(4)}','SN31','M31'),
      ('${uuid(32)}','${uuid(2)}','${uuid(4)}','SN32','M32'),
      ('${uuid(33)}','${uuid(3)}','${uuid(4)}','SN33','M33'),
      ('${uuid(34)}','${uuid(2)}','${uuid(5)}','SN34','M34');
    insert into order_documents values ('${uuid(10)}','identity','pending'), ('${uuid(10)}','payment_proof','approved'),
      ('${uuid(11)}','identity','approved'), ('${uuid(11)}','payment_proof','approved');
  `);
  const docs = await migration('20240101000154_order_document_verification.sql');
  await db.exec(docs.slice(docs.indexOf('create function public.guard_order_document_confirmation'), docs.indexOf('create function public.review_order_document')));
  await db.exec(await migration('20240101000161_order_unit_assignments.sql'));

  const available = (order, include = true) => db.query(
    'select id, serial_number, motor_number, assigned from public.list_order_physical_units($1, $2) order by id',
    [[uuid(order)], include],
  ).then(({ rows }) => rows);
  const confirm = (order, item, units) => db.query('select public.confirm_commerce_order($1, $2)', [
    uuid(order), JSON.stringify(units.map((unit) => ({ item_id: uuid(item), unit_id: uuid(unit) }))),
  ]);
  await db.exec('set role authenticated');
  assert.deepEqual(await available(10), []);
  await db.exec("set test.manage = 'on'");
  assert.deepEqual((await available(10)).map(({ id }) => id), [uuid(30), uuid(31), uuid(32)]);
  assert.deepEqual(await available(12), []);
  await assert.rejects(db.query('select public.confirm_commerce_order($1)', [uuid(10)]), /Select a physical unit/);
  await assert.rejects(db.query('select public.confirm_commerce_order($1, $2)', [uuid(10), '{}']), /Select a physical unit/);
  await assert.rejects(confirm(10, 20, [31, 31]), /different physical unit/);
  await assert.rejects(confirm(10, 21, [31, 32]), /different physical unit/);
  await assert.rejects(confirm(10, 20, [31, 33]), /no longer available/);
  await assert.rejects(confirm(10, 20, [31, 34]), /no longer available/);
  await assert.rejects(confirm(10, 20, [31, 32]), /Approve all required ID documents/);
  assert.deepEqual((await available(10)).map(({ id }) => id), [uuid(30), uuid(31), uuid(32)]);
  await db.exec("reset role; update order_documents set verification_status = 'approved'; set role authenticated");
  await confirm(10, 20, [31, 32]);
  assert.deepEqual(await available(10, false), [
    { id: uuid(31), serial_number: 'SN31', motor_number: 'M31', assigned: true },
    { id: uuid(32), serial_number: 'SN32', motor_number: 'M32', assigned: true },
  ]);
  assert.deepEqual((await available(11)).map(({ id }) => id), [uuid(30)]);
  await assert.rejects(confirm(11, 21, [31]), /no longer available/);
  await db.query('select public.confirm_commerce_order($1)', [uuid(13)]);
  assert.deepEqual((await available(13, false)).map(({ id }) => id), [uuid(30)]);
  await db.exec('reset role');
  assert.equal((await db.query('select stock from branch_inventory')).rows[0].stock, 0);

  await db.exec(`
    create table branches (id uuid, active boolean);
    create table products (id uuid, active boolean, product_type text);
    create table product_variants (id uuid, product_id uuid, active boolean);
    insert into branches values ('${uuid(2)}', true), ('${uuid(3)}', true);
    insert into products values ('${uuid(40)}', true, 'ebike');
    insert into product_variants values ('${uuid(4)}', '${uuid(40)}', true);
    insert into ebike_units (id, branch_id, variant_id, serial_number, motor_number) values
      ('${uuid(35)}','${uuid(2)}','${uuid(4)}','SN35','M35'),
      ('${uuid(36)}','${uuid(2)}','${uuid(4)}','SN36','M36');
    update branch_inventory set stock = 2;
    create function public.create_walk_in_sale_unpriced(
      text,text,uuid,text,text,text,integer,text,text,text,text,text,p_items jsonb
    ) returns uuid language plpgsql security definer as $$
    declare v_order_id uuid := gen_random_uuid();
    begin
      insert into orders(id, branch_id, order_source) values (v_order_id, $3, 'walk_in');
      insert into order_items select gen_random_uuid(), v_order_id, line.variant_id, 'ebike', line.quantity
        from jsonb_to_recordset(p_items) line(variant_id uuid, quantity integer);
      perform public.confirm_commerce_order(v_order_id);
      update orders set status = 'completed' where id = v_order_id;
      return v_order_id;
    end $$;
  `);
  await db.exec(await migration('20240101000162_walk_in_unit_assignments.sql'));
  await db.exec('set role authenticated');
  const catalog = await db.query('select id from public.list_walk_in_physical_units($1, $2) order by id', [uuid(2), [uuid(4)]]);
  assert.deepEqual(catalog.rows.map(({ id }) => id), [uuid(35), uuid(36)]);
  const otherBranch = await db.query('select id from public.list_walk_in_physical_units($1, $2)', [uuid(3), [uuid(4)]]);
  assert.deepEqual(otherBranch.rows, []);
  const sale = (units) => db.query(
    'select public.create_walk_in_sale_unpriced(null,null,$1,null,null,null,null,null,null,null,null,null,$2) as id',
    [uuid(2), JSON.stringify([{ variant_id: uuid(4), quantity: 1, unit_ids: units }])],
  );
  await assert.rejects(sale([]), /Select a physical unit/);
  await assert.rejects(sale([uuid(33)]), /no longer available/);
  const created = (await sale([uuid(36)])).rows[0].id;
  assert.deepEqual((await db.query('select id from public.list_order_physical_units($1, false)', [[created]]).then(({ rows }) => rows)).map(({ id }) => id), [uuid(36)]);
  await assert.rejects(sale([uuid(36)]), /no longer available/);
  await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int as count from orders where order_source = 'walk_in'")).rows[0].count, 2);
  assert.equal((await db.query('select stock from branch_inventory')).rows[0].stock, 1);
  await db.exec(`
    alter table orders add column completed_at timestamptz;
    alter table order_items add column cost_total_minor bigint, add column unit_cost_minor integer;
    alter table ebike_units add column unit_cost_minor integer;
    create table customer_releases (order_id uuid);
    create table ebike_warranty_handovers (order_id uuid);
    create table order_item_cost_allocations (
      order_item_id uuid, ebike_unit_id uuid, quantity int, unit_cost_minor int,
      status text default 'allocated'
    );
    update ebike_units set unit_cost_minor = 1500 where id = '${uuid(35)}';
    insert into ebike_units (id, branch_id, variant_id, serial_number, motor_number, unit_cost_minor) values
      ('${uuid(37)}','${uuid(2)}','${uuid(4)}','SN37','M37',2500);
    update branch_inventory set stock = 2;
  `);
  await db.exec(await migration('20240101000068_order_item_inventory_cost_snapshots.sql'));
  await db.exec(await migration('20240101000163_reassign_order_physical_units.sql'));
  await db.exec('set role authenticated');
  await confirm(11, 21, [35]);
  const physical = await available(11);
  assert.deepEqual(physical.map(({ id, assigned }) => [id, assigned]), [[uuid(35), true], [uuid(37), false]]);
  const swap = (previous, next, order = 11, item = 21) => db.query(
    'select public.reassign_order_physical_units($1, $2)',
    [uuid(order), JSON.stringify([{ item_id: uuid(item), previous_unit_id: uuid(previous), unit_id: uuid(next) }])],
  );
  await assert.rejects(db.query('select public.reassign_order_physical_units($1, $2)', [
    uuid(10), JSON.stringify([31, 32].map((id) => ({ item_id: uuid(20), previous_unit_id: uuid(id), unit_id: uuid(37) }))),
  ]), /different physical unit/);
  await assert.rejects(swap(35, 33), /no longer available/);
  await assert.rejects(swap(35, 36), /no longer available/);
  await db.exec("set test.manage = 'off'");
  await assert.rejects(swap(35, 37), /not allowed to change order units/);
  await db.exec("set test.manage = 'on'");
  await swap(35, 37);
  await assert.rejects(swap(35, 37), /Assigned units changed/);
  assert.deepEqual(await available(11, false), [{ id: uuid(37), serial_number: 'SN37', motor_number: 'M37', assigned: true }]);
  await db.exec('reset role');
  assert.equal((await db.query('select stock from branch_inventory')).rows[0].stock, 1);
  assert.deepEqual((await db.query('select status, order_item_id from ebike_units where id = $1', [uuid(35)])).rows,
    [{ status: 'in_stock', order_item_id: null }]);
  assert.deepEqual((await db.query('select unit_cost_minor, cost_total_minor from order_items where id = $1', [uuid(21)])).rows,
    [{ unit_cost_minor: 2500, cost_total_minor: 2500 }]);
  assert.deepEqual((await db.query('select status from order_item_cost_allocations where order_item_id = $1 order by ebike_unit_id', [uuid(21)])).rows,
    [{ status: 'released' }, { status: 'allocated' }]);
  await db.query('insert into customer_releases values ($1)', [uuid(11)]);
  await assert.rejects(swap(37, 35), /awaiting release/);
  await db.query("update orders set status = 'completed', completed_at = now() where id = $1", [uuid(11)]);
  await assert.rejects(swap(37, 35), /awaiting release/);
  assert.deepEqual(await available(11, false), [{ id: uuid(37), serial_number: 'SN37', motor_number: 'M37', assigned: true }]);});