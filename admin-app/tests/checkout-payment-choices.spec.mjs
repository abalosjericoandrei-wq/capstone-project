import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = (name) => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');

test('checkout persists reservation, full, and in-store payments with the correct proof state', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const user = randomUUID();
  const branch = randomUUID();
  const zone = randomUUID();
  const bike = randomUUID();
  const part = randomUUID();
  const wallet = randomUUID();
  const card = randomUUID();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select '${user}'::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$ select true $$;
    create function public.handle_updated_at() returns trigger language plpgsql as $$ begin return new; end $$;
    create table public.users (id uuid primary key);
    insert into public.users values (auth.uid());
    create table storage.objects (bucket_id text, name text, metadata jsonb);
    create table public.storefront_legal_policy_versions (id bigint, slug text, version text);
    create table public.payment_recipients (id uuid primary key, provider text, payment_method_name text, active boolean);
    insert into public.payment_recipients values ('${wallet}', 'gcash', 'Maya', true), ('${card}', 'card', 'Credit Card', true);
  `);
  const schema = await migration('20240101000009_commerce_schema.sql');
  await db.exec(schema.slice(schema.indexOf('create table public.branches')));
  await db.exec(`
    alter table public.orders add column order_source text default 'online',
      add column payment_recipient_id uuid, add column return_policy_version text;
    create function public.apply_product_discounts_to_order(uuid, text, text, text)
      returns void language plpgsql as $$ begin return; end $$;
    insert into public.branches (id, slug, name, address) values ('${branch}', 'main', 'Main', 'Main Street');
    insert into public.delivery_zones (id, name, fee_minor) values ('${zone}', 'Local', 2000);
    insert into public.products (id, slug, name, product_type) values
      ('${bike}', 'bike', 'Bike', 'ebike'), ('${part}', 'part', 'Part', 'part');
    insert into public.product_variants (id, product_id, sku, name, price_minor, reservation_minor) values
      ('${bike}', '${bike}', 'BIKE', 'Black', 100000, 10000),
      ('${part}', '${part}', 'PART', 'Part', 10000, 0);
    insert into public.branch_inventory (branch_id, variant_id, stock)
      values ('${branch}', '${bike}', 20), ('${branch}', '${part}', 20);
  `);
  const order = await migration('20240101000011_commerce_order_rpcs.sql');
  await db.exec(order.slice(0, order.indexOf('revoke all on function public.create_commerce_order')));
  const online = await migration('20240101000034_online_order_payment_window.sql');
  await db.exec(online.slice(0, online.indexOf('create unique index')));
  const homeCredit = await migration('20240101000035_home_credit_downpayment_schema.sql');
  await db.exec(homeCredit.slice(0, homeCredit.indexOf('drop function')));
  const paymentFlow = await migration('20240101000036_home_credit_downpayment_payment_flow.sql');
  await db.exec(paymentFlow.slice(0, paymentFlow.indexOf('create or replace function public.create_commerce_order_with_recipient')));
  await db.exec(paymentFlow.slice(paymentFlow.indexOf('create or replace function public.set_online_order_payment_state'),
    paymentFlow.indexOf('drop function if exists public.customer_order_payment_details')));
  await db.exec(`
    create trigger orders_require_payment_account before insert on public.orders
      for each row execute function public.require_configured_payment_recipient();
    update public.product_variants set home_credit_downpayment_minor = 12000 where id = '${bike}';
  `);
  const policies = await migration('20240101000136_checkout_policy_discount_path.sql');
  await db.exec(policies.slice(0, policies.indexOf('-- Preserve the public wrapper')));
  await db.exec(await migration('20240101000089_discounted_storefront_orders.sql').then((sql) => sql.slice(sql.indexOf('create function'))));
  await db.exec(await migration('20240101000101_checkout_submissions.sql'));
  await db.exec(await migration('20240101000169_checkout_payment_choices.sql'));
  await db.exec(await migration('20240101000170_delivery_full_payment.sql'));

  async function checkout({ method, provider = null, recipient = null, timing = null, variant = bike, delivery = false,
    submission = randomUUID() }) {
    const identityPath = user + '/' + randomUUID() + '.jpg';
    await db.query('insert into storage.objects values ($1, $2, $3)', [
      'njet-order-documents', identityPath, { size: 100, mimetype: 'image/jpeg' },
    ]);
    const { rows: [row] } = await db.query(`
      select public.create_checkout_order(
        'Customer Test', '09171234567', $1, $2, $3, 'Street', 'Barangay', 'City', 'Province', null,
        $4, $5, $6, null, 'NJET-TERMS-2026-1', 'NJET-RETURNS-2026-2', 'NJET-PRIVACY-2026-1',
        true, true, $7, $8, null, $9, $10
      ) as id
    `, [delivery ? 'delivery' : 'pickup', delivery ? null : branch, delivery ? zone : null,
      method, provider, recipient, JSON.stringify([{ variant_id: variant, quantity: 1 }]),
      JSON.stringify(variant === bike ? [{ kind: 'identity', object_path: identityPath }] : []),
      submission, timing]);
    return (await db.query(`
      select status, online_due_minor, reservation_due_minor, balance_due_minor,
        home_credit_downpayment_due_minor, pickup_card_payment_name
      from public.orders where id = $1
    `, [row.id])).rows[0];
  }

  const onlineAccount = { method: 'online', provider: 'gcash', recipient: wallet };
  const due = async (options) => {
    const o = await checkout(options);
    return [o.status, o.online_due_minor, o.reservation_due_minor, o.balance_due_minor,
      o.home_credit_downpayment_due_minor, o.pickup_card_payment_name];
  };
  assert.deepEqual(await due({ ...onlineAccount, timing: 'reservation' }), ['awaiting_payment', 10000, 10000, 90000, 0, null]);
  assert.deepEqual(await due({ ...onlineAccount, timing: 'full' }), ['awaiting_payment', 100000, 0, 0, 0, null]);
  assert.deepEqual(await due({ ...onlineAccount, timing: 'full', delivery: true }), ['awaiting_payment', 102000, 0, 0, 0, null]);
  assert.deepEqual(await due({ method: 'cash', delivery: true }), ['awaiting_confirmation', 0, 0, 102000, 0, null]);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'reservation', delivery: true }), /must be paid in full/);
  assert.deepEqual(await due({ ...onlineAccount, timing: 'full', variant: part }), ['awaiting_payment', 10000, 0, 0, 0, null]);
  assert.deepEqual(await due({ method: 'home_credit' }), ['awaiting_confirmation', 0, 0, 100000, 0, null]);
  const pickupCard = { method: 'store_card', provider: 'card', recipient: card };
  assert.deepEqual(await due(pickupCard), ['awaiting_confirmation', 0, 0, 100000, 0, 'Credit Card']);
  await assert.rejects(checkout({ ...pickupCard, delivery: true }), /store pickup only/);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'full', provider: 'card', recipient: card }), /active online payment/);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'reservation', variant: part }), /no reservation fee/);
  await assert.rejects(checkout({ method: 'cash' }), /Cash payment is unavailable/);
  await assert.rejects(checkout({ method: 'home_credit', variant: part }), /e-bike orders only/);
});
