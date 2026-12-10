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
    create table auth.users (id uuid primary key);
    create table public.users (id uuid primary key);
    alter table orders add column fulfillment text not null default 'pickup';
    alter table orders add column created_at timestamptz not null default '2024-01-01';
    alter table orders add column updated_at timestamptz not null default now();
    create table service_appointments (id uuid primary key);
    create table order_items (id uuid primary key, order_id uuid, product_type text, product_name text, variant_id uuid, quantity integer);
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
  const complete = (id, confirmed, units, date = '2025-01-31', reference = null) => asStaff(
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
  const deliveryUnits = [{ unit_id: first, wheel_count: 2 }, { unit_id: second, wheel_count: 4 }];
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
  await assert.rejects(complete(delivery, true, [deliveryUnits[0], deliveryUnits[0]]), /every assigned E-bike/);
  await assert.rejects(complete(delivery, true, deliveryUnits, '2023-12-31'), /handover date/);
  await assert.rejects(asStaff("select complete_commerce_order_with_payment($1, 10000, 'cash', null, null)", [delivery]), /permission denied/);
  assert.equal((await getOrder(delivery)).status, 'confirmed');
  assert.deepEqual((await db.query('select order_id from order_payment_transactions')).rows, []);
  assert.deepEqual((await db.query('select unit_id from ebike_warranty_handovers')).rows, []);
  await db.exec("alter table order_payment_transactions add constraint test_ledger_failure check (reference is distinct from 'reject')");
  await assert.rejects(complete(delivery, true, deliveryUnits, '2025-01-31', 'reject'), /test_ledger_failure/);
  assert.deepEqual((await db.query('select unit_id from ebike_warranty_handovers')).rows, []);
  assert.equal((await getOrder(delivery)).status, 'confirmed');

  await complete(delivery, true, deliveryUnits);
  await assert.rejects(complete(delivery, true, deliveryUnits), /Only confirmed/);
  const settled = await getOrder(delivery);
  assert.equal(settled.status, 'completed');
  assert.equal(settled.fulfillment_status, 'fulfilled');
  assert.equal(settled.handed_over_by, actor);
  assert.equal(settled.handed_over_at.toISOString(), '2025-01-30T16:00:00.000Z');
  assert.deepEqual((await db.query('select amount_minor from order_payment_transactions where order_id = $1', [delivery])).rows, [{ amount_minor: 10000 }]);
  assert.deepEqual((await db.query(`
    select original_serial, service_warranty_deadline(handover_on, wheel_count)::text as deadline
    from ebike_warranty_handovers where order_id = $1 order by original_serial
  `, [delivery])).rows, [{ original_serial: 'B1', deadline: '2025-02-07' }, { original_serial: 'B2', deadline: '2025-04-30' }]);

  await mark(homeCredit, 'ready_for_pickup');
  const ready = await getOrder(homeCredit);
  assert.deepEqual(ready.fulfillment_queued_at, ready.ready_for_pickup_at);
  await assert.rejects(asStaff("select reassign_order_physical_units($1, '[]')", [homeCredit]), /cannot change after/);
  await db.query("update orders set status = 'awaiting_confirmation' where id = $1", [homeCredit]);
  const reset = await getOrder(homeCredit);
  assert.equal(reset.fulfillment_status, 'unfulfilled');
  assert.equal(reset.ready_for_pickup_at, null);
  await db.query("update orders set status = 'confirmed' where id = $1", [homeCredit]);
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

  await complete(counter, true, []);
  assert.equal((await getOrder(counter)).fulfillment_status, 'fulfilled');
});
