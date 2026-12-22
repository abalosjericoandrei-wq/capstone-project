import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = (name) => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');

test('fulfillment is branch-scoped and releases payment and every warranty in one transaction', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile(new URL('./fixtures/admin-order-completion.sql', import.meta.url), 'utf8'));
  await db.exec(`
    create role service_role;
    alter table public.orders add column order_number text;
    create table audit_logs(actor_id uuid, action text, table_name text, record_id text, new_data jsonb);
    create table products(id uuid primary key, category_id uuid, subcategory_id uuid);
    create table product_variants(id uuid primary key, product_id uuid);
    create table product_subcategories(id uuid primary key, category_id uuid, name text);
    create table auth.users (id uuid primary key);
    create table public.users (id uuid primary key);
    alter table orders add column fulfillment text not null default 'pickup';
    alter table orders add column created_at timestamptz not null default '2024-01-01';
    alter table orders add column updated_at timestamptz not null default now();
    create table service_appointments (id uuid primary key);
    create table order_items (id uuid primary key, order_id uuid, product_type text, product_name text, variant_id uuid, quantity integer, variant_name text);
    create table ebike_units (
      id uuid primary key, order_item_id uuid, branch_id uuid, variant_id uuid, transfer_id uuid,
      status text, serial_number text, motor_number text
    );
    create or replace function public.current_user_can_access_branch(branch_id uuid)
    returns boolean language sql stable as $$
      select branch_id::text = current_setting('test.branch', true)
    $$;
  `);
  for (const name of [
    '20240101000038_home_credit_processing_details.sql',
    '20240101000060_order_completion_payment_capture.sql',
    '20240101000061_order_completion_timestamp.sql',
    '20240101000121_service_warranty_records.sql',
    '20240101000163_reassign_order_physical_units.sql',
  ]) {
    await db.exec(await migration(name));
  }
  const [actor, branch, otherBranch, historical, delivery, homeCredit, counter, blocked, variant] =
    Array.from({ length: 9 }, () => randomUUID());
  await db.query("select set_config('test.actor_id', $1, false), set_config('test.branch', $2, false), set_config('test.can_manage_orders', 'true', false)", [actor, branch]);
  await db.query('insert into auth.users values ($1)', [actor]);
  await db.query('insert into public.users values ($1)', [actor]);
  await db.query(`
    insert into orders (id, branch_id, status, payment_method, fulfillment, total_minor, order_source, confirmed_at)
      values ($1, $6, 'completed', 'cash', 'pickup', 10000, 'online', now()),
        ($2, $6, 'confirmed', 'cash', 'delivery', 10000, 'online', now()),
        ($3, $6, 'confirmed', 'home_credit', 'pickup', 10000, 'online', now()),
        ($4, $6, 'confirmed', 'cash', 'pickup', 10000, 'walk_in', now()),
        ($5, $7, 'confirmed', 'home_credit', 'pickup', 10000, 'online', now())
  `, [historical, delivery, homeCredit, counter, blocked, branch, otherBranch]);
  async function addUnit(orderId, serial) {
    const itemId = randomUUID();
    const unitId = randomUUID();
    await db.query("insert into order_items values ($1, $2, 'ebike', 'Model', $3, 1)", [itemId, orderId, variant]);
    await db.query("insert into ebike_units values ($1, $2, $3, $4, null, 'sold', $5, $5 || '-motor')", [unitId, itemId, branch, variant, serial]);
    return unitId;
  }
  const first = await addUnit(delivery, 'B1');
  const second = await addUnit(delivery, 'B2');
  const financedUnit = await addUnit(homeCredit, 'HC1');
  await db.exec(await migration('20240101000199_order_fulfillment_and_handover.sql'));

  await db.exec(await migration('20240101000214_automatic_original_handovers.sql'));
  await db.query('insert into products values ($1,$1,$1)', [variant]);
  await db.query('insert into product_variants values ($1,$1)', [variant]);
  await db.query("insert into product_subcategories values ($1,$1,'2 Wheels')", [variant]);

  async function asStaff(sql, params = []) {
    await db.exec('set role authenticated');
    try {
      return await db.query(sql, params);
    } finally {
      await db.exec('reset role');
    }
  }
  const mark = (id, status, rider = null, tracking = null) => asStaff(
    'select mark_order_fulfillment($1, $2, $3, $4)', [id, status, rider, tracking],
  );
  const complete = (id, confirmed, units, date = null, reference = null) => asStaff(
    "select complete_commerce_order_with_payment($1, 10000, 'cash', null, $5, $2, $3::jsonb, $4::date)",
    [id, confirmed, JSON.stringify(units), date, reference],
  );
  const finance = (id, account, units) => asStaff(
    'select complete_commerce_order_with_home_credit($1, $2, 2000, 12, 900, true, $3::jsonb)',
    [id, account, JSON.stringify(units)],
  );
  const getOrder = async (id) => (await db.query('select * from orders where id = $1', [id])).rows[0];
  assert.equal((await getOrder(historical)).fulfillment_status, 'fulfilled');
  assert.equal((await getOrder(historical)).handed_over_at, null);
  assert.deepEqual((await getOrder(delivery)).fulfillment_queued_at, (await getOrder(delivery)).confirmed_at);

  await assert.rejects(mark(blocked, 'ready_for_pickup'), /not allowed to manage this branch/);
  await assert.rejects(finance(blocked, 'ACCOUNT', []), /not allowed to manage this branch/);
  await assert.rejects(mark(delivery, 'ready_for_pickup'), /matches the order method/);
  const deliveryUnits = [{ unit_id: first, wheel_count: 2 }, { unit_id: second, wheel_count: 2 }];
  await assert.rejects(complete(delivery, true, deliveryUnits), /Mark the order out for delivery/);
  await mark(delivery, 'out_for_delivery', ' Alex ', ' REF-01 ');
  const dispatched = await getOrder(delivery);
  assert.equal(dispatched.fulfillment_status, 'out_for_delivery');
  assert.equal(dispatched.dispatched_by, actor);
  assert.equal(dispatched.delivery_rider_name, 'Alex');
  assert.equal(dispatched.delivery_tracking_ref, 'REF-01');
  assert.deepEqual(dispatched.fulfillment_queued_at, dispatched.dispatched_at);
  await mark(delivery, 'out_for_delivery');
  assert.deepEqual((await getOrder(delivery)).dispatched_at, dispatched.dispatched_at);
  await db.query("update orders set status = 'awaiting_confirmation' where id = $1", [delivery]);
  const returned = await getOrder(delivery);
  assert.equal(returned.fulfillment_status, 'unfulfilled');
  assert.equal(returned.dispatched_at, null);
  assert.equal(returned.dispatched_by, null);
  assert.equal(returned.delivery_rider_name, null);
  assert.equal(returned.delivery_tracking_ref, null);
  await db.query("update orders set status = 'confirmed' where id = $1", [delivery]);
  await mark(delivery, 'out_for_delivery', 'Alex', 'REF-01');
  await assert.rejects(asStaff("select reassign_order_physical_units($1, '[]')", [delivery]), /cannot change after/);
  await assert.rejects(complete(delivery, false, deliveryUnits), /Confirm the physical handover/);
  await assert.rejects(complete(delivery, true, [deliveryUnits[0], deliveryUnits[0]]), /units changed/);
  await assert.rejects(complete(delivery, true, deliveryUnits, '2023-12-31'), /handover date/);
  await assert.rejects(asStaff("select complete_commerce_order_with_payment($1, 10000, 'cash', null, null)", [delivery]), /permission denied/);
  assert.equal((await getOrder(delivery)).status, 'confirmed');
  assert.deepEqual((await db.query('select order_id from order_payment_transactions')).rows, []);
  assert.deepEqual((await db.query('select unit_id from ebike_warranty_handovers')).rows, []);
  await db.exec("alter table order_payment_transactions add constraint test_ledger_failure check (reference is distinct from 'reject')");
  await assert.rejects(complete(delivery, true, deliveryUnits, null, 'reject'), /test_ledger_failure/);
  assert.deepEqual((await db.query('select unit_id from ebike_warranty_handovers')).rows, []);
  assert.equal((await getOrder(delivery)).status, 'confirmed');

  await db.exec("update product_subcategories set name='Unknown'");
  await assert.rejects(complete(delivery, true, deliveryUnits), /subcategory/);
  await db.exec("update product_subcategories set name='2 Wheels'");
  await db.exec("alter table ebike_warranty_handovers add constraint force_failure check (original_serial <> 'B2')");
  await assert.rejects(complete(delivery, true, deliveryUnits), /force_failure/);
  assert.equal((await getOrder(delivery)).status, 'confirmed');
  assert.equal((await db.query('select * from ebike_warranty_handovers')).rows.length, 0);
  await db.exec("alter table ebike_warranty_handovers drop constraint force_failure");
  await assert.rejects(asStaff("select * from review_original_handovers()"), /permission denied/);
  await complete(delivery, true, deliveryUnits);
  const warranties = await asStaff('select * from order_warranty_units($1)', [delivery]);
  assert.equal(warranties.rows.length, 2);
  assert.ok(warranties.rows.every(unit => unit.automatic && unit.motor && unit.deadline));
  await assert.rejects(complete(delivery, true, deliveryUnits), /Only confirmed/);
  const settled = await getOrder(delivery);
  assert.equal(settled.status, 'completed');
  assert.equal(settled.fulfillment_status, 'fulfilled');
  assert.equal(settled.handed_over_by, actor);
  assert.deepEqual(settled.handed_over_at, settled.completed_at);
  assert.deepEqual((await db.query('select amount_minor from order_payment_transactions where order_id = $1', [delivery])).rows, [{ amount_minor: 10000 }]);
  assert.deepEqual((await db.query(`
    select original_serial, handover_on = (now() at time zone 'Asia/Manila')::date as today
    from ebike_warranty_handovers where order_id = $1 order by original_serial
  `, [delivery])).rows, [{ original_serial: 'B1', today: true }, { original_serial: 'B2', today: true }]);

  await mark(homeCredit, 'ready_for_pickup');
  const ready = await getOrder(homeCredit);
  assert.deepEqual(ready.fulfillment_queued_at, ready.ready_for_pickup_at);
  await assert.rejects(asStaff("select reassign_order_physical_units($1, '[]')", [homeCredit]), /cannot change after/);
  await db.query("update orders set status = 'awaiting_confirmation' where id = $1", [homeCredit]);
  const reset = await getOrder(homeCredit);
  assert.equal(reset.fulfillment_status, 'unfulfilled');
  assert.equal(reset.ready_for_pickup_at, null);
  await db.query("update orders set status = 'confirmed' where id = $1", [homeCredit]);
  await db.exec("update product_subcategories set name='3 Wheels'");
  const financingUnits = [{ unit_id: financedUnit, wheel_count: 3 }];
  await assert.rejects(
    asStaff("select complete_commerce_order_with_home_credit($1, 'ACCOUNT', 2000, 12, 900)", [homeCredit]),
    /permission denied/,
  );
  await assert.rejects(finance(homeCredit, '', financingUnits), /Enter valid Home Credit account/);
  assert.deepEqual((await db.query('select unit_id from ebike_warranty_handovers where order_id = $1', [homeCredit])).rows, []);
  await finance(homeCredit, 'ACCOUNT', financingUnits);
  assert.equal((await getOrder(homeCredit)).fulfillment_status, 'fulfilled');
  assert.deepEqual((await db.query('select terms_months from order_home_credit_details where order_id = $1', [homeCredit])).rows, [{ terms_months: 12 }]);
  assert.deepEqual((await db.query(`
    select wheel_count, handover_on = (now() at time zone 'Asia/Manila')::date as today
    from ebike_warranty_handovers where order_id = $1
  `, [homeCredit])).rows, [{ wheel_count: 3, today: true }]);

  const extra = randomUUID();
  await db.query("insert into order_items values ($1,$2,'ebike','X',$3,1)", [extra, counter, variant]);
  await assert.rejects(complete(counter, true, []), /units changed/);
  await db.query("delete from order_items where id=$1", [extra]);
  await db.query("insert into order_items values ($1,$2,'part','X',$3,1)", [extra, counter, variant]);
  await complete(counter, true, []);
  await addUnit(historical, 'OLD');
  const review = async (ids = []) => (await db.query('select * from review_original_handovers($1::uuid[])', [ids])).rows;
  assert.equal((await review()).find(row => row.serial === 'OLD').result, 'Missing completion date');
  await db.query("update orders set completed_at = '2024-05-01' where id = $1", [historical]);
  assert.equal((await review()).find(row => row.serial === 'OLD').result, 'Ready');
  const preview = await db.exec(await readFile(new URL('../supabase/warranty-preview.sql', import.meta.url), 'utf8'));
  const old = preview.flatMap(result => result.rows).find(row => row.serial === 'OLD');
  assert.equal(old.maintenance_deadline.toISOString().slice(0,10), '2026-05-01');
  assert.equal((await review([historical]))[0].result, 'Recorded');
  assert.equal((await review([historical]))[0].result, 'Already recorded');
  assert.equal((await asStaff('select * from order_warranty_units($1)', [historical])).rows[0].deadline.toISOString().slice(0,10), '2024-08-01');
  assert.equal((await db.query('select * from audit_logs')).rows.length, 4);
  assert.equal((await getOrder(counter)).fulfillment_status, 'fulfilled');
});
