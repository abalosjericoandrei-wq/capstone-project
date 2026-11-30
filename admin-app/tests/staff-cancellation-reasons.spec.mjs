
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const staff = '00000000-0000-4000-8000-000000000001';
const customer = '00000000-0000-4000-8000-000000000002';
const id = '00000000-0000-4000-8000-000000000003';
const branch = '00000000-0000-4000-8000-000000000004';

test('staff cancellations require a reason and preserve stock and appointment access rules', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('test.uid')::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql stable as
      $$ select case when $1 = 'storefront.access' then auth.uid() = '${customer}'::uuid
        else auth.uid() = '${staff}'::uuid end $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql stable as
      $$ select $1 = '${branch}'::uuid $$;
    create table public.users (id uuid primary key);
    insert into public.users values ('${staff}'), ('${customer}');
    create table public.orders (
      id uuid primary key, branch_id uuid, status text, cancelled_by uuid, cancelled_at timestamptz
    );
    create table public.order_items (id uuid, order_id uuid, variant_id uuid, product_type text, quantity integer);
    create table public.branch_inventory (branch_id uuid, variant_id uuid, stock integer);
    create table public.ebike_units (order_item_id uuid, status text);
    create function public.cancel_commerce_order(uuid) returns void language plpgsql as $$ begin end $$;
    create table public.service_appointments (
      id uuid primary key, customer_id uuid, branch_id uuid, appointment_number text, branch_name text,
      service_mode text, service_type text, bike_make text, bike_model text, issue_description text,
      address_line1 text, barangay text, city text, province text, preferred_start_at timestamptz,
      scheduled_at timestamptz, status text, estimate_minor integer, final_total_minor integer,
      created_at timestamptz, bike_serial_number text, updated_by uuid
    );
    insert into public.orders values ('${id}', '${branch}', 'confirmed', null, null);
    insert into public.branch_inventory values ('${branch}', '${id}', 0);
    insert into public.order_items values ('${id}', '${id}', '${id}', 'ebike', 1);
    insert into public.ebike_units values ('${id}', 'sold');
    insert into public.service_appointments (id, customer_id, branch_id, status)
      values ('${id}', '${customer}', '${branch}', 'requested'),
             ('${branch}', '${customer}', '${branch}', 'confirmed');
  `);
  for (const file of [
    '20240101000046_service_appointment_cancellation_requests.sql',
    '20240101000112_customer_appointment_detail.sql',
    '20240101000151_staff_cancellation_reasons.sql',
  ]) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
  }

  const signIn = (user) => db.query("select set_config('test.uid', $1, false)", [user]);
  const cancelOrder = (reason) => db.query('select public.cancel_commerce_order($1, $2)', [id, reason]);
  await signIn(customer);
  await assert.rejects(cancelOrder('Wrong order'), /not allowed/);
  const request = await db.query(
    "select public.request_service_appointment_cancellation($1, 'Schedule', 'Customer cannot attend') as id",
    [branch],
  );

  await signIn(staff);
  await assert.rejects(cancelOrder(' \t\n '), /Enter a cancellation reason/);
  const orderState = () => db.query('select status, cancellation_reason, cancelled_by, cancelled_at from public.orders');
  assert.equal((await orderState()).rows[0].status, 'confirmed');
  assert.equal((await db.query('select stock from public.branch_inventory')).rows[0].stock, 0);
  await cancelOrder('  Duplicate order  ');
  const order = (await orderState()).rows[0];
  assert.equal(order.cancellation_reason, 'Duplicate order');
  assert.equal(order.cancelled_by, staff);
  assert.ok(order.cancelled_at);
  assert.equal((await db.query('select stock from public.branch_inventory')).rows[0].stock, 1);
  assert.deepEqual((await db.query('select status, order_item_id from public.ebike_units')).rows[0],
    { status: 'in_stock', order_item_id: null });
  await assert.rejects(cancelOrder('Repeat attempt'), /no longer be cancelled/);

  await assert.rejects(db.query("update public.service_appointments set status = 'cancelled' where id = $1", [id]),
    /Enter a cancellation reason/);
  await db.query("update public.service_appointments set status = 'cancelled', cancellation_reason = ' Schedule conflict ' where id = $1", [id]);
  await db.query("select public.review_service_appointment_cancellation($1, 'approve')", [request.rows[0].id]);
  const appointment = (await db.query('select cancellation_reason, cancelled_by, cancelled_at from public.service_appointments where id = $1', [id])).rows[0];
  assert.equal(appointment.cancellation_reason, 'Schedule conflict');
  assert.equal(appointment.cancelled_by, staff);
  assert.ok(appointment.cancelled_at);
  const detail = (appointmentId) => db.query(
    'select cancellation_reason from public.customer_service_appointment_detail($1)', [appointmentId],
  );
  assert.deepEqual((await detail(id)).rows, []);
  await signIn(customer);
  assert.deepEqual((await detail(id)).rows, [{ cancellation_reason: 'Schedule conflict' }]);
  assert.deepEqual((await detail(branch)).rows, [{ cancellation_reason: 'Customer cannot attend' }]);
});
