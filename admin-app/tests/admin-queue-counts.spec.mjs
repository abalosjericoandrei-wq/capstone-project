import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('grouped counts preserve branch RLS, status groups, search and Manila day boundaries', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const branch = '00000000-0000-4000-8000-000000000001';
  const other = '00000000-0000-4000-8000-000000000002';
  await db.exec(`
    create role anon;
    create role authenticated;
    create table orders (
      branch_id uuid, status text, fulfillment_status text, order_number text, customer_name text, contact_number text,
      created_at timestamptz, completed_at timestamptz, cancelled_at timestamptz, updated_at timestamptz
    );
    create table service_appointments (
      branch_id uuid, status text, appointment_number text, customer_name text, contact_number text,
      bike_make text, bike_model text, bike_serial_number text, branch_name text, scheduled_at timestamptz
    );
    alter table orders enable row level security;
    alter table service_appointments enable row level security;
    grant select on orders, service_appointments to authenticated;
    create policy visible_orders on orders for select to authenticated using (branch_id = '${branch}');
    create policy visible_appointments on service_appointments for select to authenticated using (branch_id = '${branch}');
    insert into orders (branch_id, status, fulfillment_status, contact_number, created_at, updated_at) values
      ('${branch}', 'confirmed', 'ready_for_pickup', '09112223333', '2026-11-30T16:00:00Z', null),
      ('${branch}', 'confirmed', 'unfulfilled', '09112223333', '2026-11-29T02:00:00Z', '2026-12-01T02:00:00Z'),
      ('${branch}', 'expired', 'unfulfilled', '09112223333', '2026-12-01T02:00:00Z', null),
      ('${branch}', 'completed', 'fulfilled', '09112223333', '2026-11-29T02:00:00Z', '2026-12-01T16:00:00Z'),
      ('${other}', 'completed', 'fulfilled', '09112223333', '2026-12-01T02:00:00Z', null);
    insert into service_appointments (branch_id, status, bike_model, scheduled_at) values
      ('${branch}', 'in_service', 'Tiger 215', '2026-11-30T16:00:00Z'),
      ('${branch}', 'cancelled', 'Tiger 215', '2026-12-01T02:00:00Z'),
      ('${branch}', 'no_show', 'Tiger 215', '2026-12-01T02:00:00Z'),
      ('${branch}', 'completed', 'Tiger 215', '2026-12-01T16:00:00Z'),
      ('${branch}', 'completed', 'Other bike', '2026-12-01T02:00:00Z'),
      ('${other}', 'completed', 'Tiger 215', '2026-12-01T02:00:00Z');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000201_group_admin_queue_counts.sql', import.meta.url), 'utf8'));
  await db.exec('set role authenticated');
  const { rows: [orders] } = await db.query(
    'select admin_order_queue_counts(null, $1, $2, $3) as counts',
    ['12223333', '2026-12-01T00:00:00+08:00', '2026-12-02T00:00:00+08:00'],
  );
  assert.deepEqual(orders.counts, { pending: 0, confirmed: 1, for_pickup_delivery: 1, completed: 0, cancelled: 1, all: 3 });
  const { rows: [appointments] } = await db.query(
    "select admin_appointment_queue_counts(null, 'tiger', '2026-12-01') as counts",
  );
  assert.deepEqual(appointments.counts, { requested: 0, confirmed: 0, in_service: 1, ready_for_pickup: 0, completed: 0, cancelled_group: 2 });
  const { rows: [hidden] } = await db.query("select admin_appointment_queue_counts($1, '', null) as counts", [other]);
  assert.ok(Object.values(hidden.counts).every((count) => count === 0));
});
