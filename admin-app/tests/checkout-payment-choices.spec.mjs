import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = (name) => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');

async function verifyCheckout(t, legacyZoneFees) {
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
  if (!legacyZoneFees) {
    await db.exec(await migration('20240101000172_delivery_zone_item_type_fees.sql'));
    const { rows: [existingZone] } = await db.query(
      'select parts_delivery_fee_minor from public.delivery_zones where id = $1', [zone],
    );
    assert.equal(existingZone.parts_delivery_fee_minor, 2000);
    await db.query('update public.delivery_zones set parts_delivery_fee_minor = 1500 where id = $1', [zone]);
  }

  let selfieRequired = false;
  async function checkout({ method, provider = null, recipient = null, timing = null, variant = bike, mixed = false, delivery = false, deliveryQuoteId = zone, address = 'Street',
    noAddress = false, itemBranch, secondBranch = itemBranch, submission = randomUUID(), includeSelfie = selfieRequired, faceMatchScore = 91 }) {
    const items = [{ variant_id: variant, quantity: 1, branch_id: itemBranch }];
    if (mixed) items.push({ variant_id: part, quantity: 1, branch_id: secondBranch });
    const identityPath = user + '/' + randomUUID() + '.jpg';
    await db.query('insert into storage.objects values ($1, $2, $3)', [
      'njet-order-documents', identityPath, { size: 100, mimetype: 'image/jpeg' },
    ]);
    const documents = variant === bike ? [{ kind: 'identity', object_path: identityPath }] : [];
    if (includeSelfie && variant === bike) {
      const selfiePath = user + '/' + randomUUID() + '.jpg';
      await db.query('insert into storage.objects values ($1, $2, $3)', [
        'njet-order-documents', selfiePath, { size: 100, mimetype: 'image/jpeg' },
      ]);
      documents.push({ kind: 'selfie', object_path: selfiePath, face_match_score: faceMatchScore });
    }
    const { rows: [row] } = await db.query(`
      select public.create_checkout_order(
        'Customer Test', '09171234567', $1, $2, $3, $11, $12, $13, $14, null,
        $4, $5, $6, null, 'NJET-TERMS-2026-1', 'NJET-RETURNS-2026-2', 'NJET-PRIVACY-2026-1',
        true, true, $7, $8, null, $9, $10
      ) as id
    `, [delivery ? 'delivery' : 'pickup', delivery ? null : branch, delivery ? deliveryQuoteId : null,
      method, provider, recipient, JSON.stringify(items),
      JSON.stringify(documents),
      submission, timing, ...(noAddress ? [null, null, null, null] : [address, 'Barangay', 'City', 'Province'])]);
    return (await db.query(`
      select * from public.orders where id = $1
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
  for (const { options, fee, total } of [
    { options: { delivery: true }, fee: 2000, total: 102000 },
    { options: { delivery: true, mixed: true }, fee: 2000, total: 112000 },
    { options: { delivery: true, variant: part }, fee: legacyZoneFees ? 2000 : 1500, total: legacyZoneFees ? 12000 : 11500 },
    { options: { variant: part }, fee: 0, total: 10000 },
  ]) {
    const order = await checkout({ ...onlineAccount, ...options, timing: 'full' });
    assert.equal(order.delivery_fee_minor, fee);
    assert.equal(order.total_minor, total);
    assert.equal(order.online_due_minor, total);
  }
  const pickupCard = { method: 'store_card', provider: 'card', recipient: card };
  assert.deepEqual(await due(pickupCard), ['awaiting_confirmation', 0, 0, 100000, 0, 'Credit Card']);
  await assert.rejects(checkout({ ...pickupCard, delivery: true }), /store pickup only/);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'full', provider: 'card', recipient: card }), /active online payment/);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'reservation', variant: part }), /no reservation fee/);
  await assert.rejects(checkout({ method: 'cash' }), /Cash payment is unavailable/);
  await assert.rejects(checkout({ method: 'home_credit', variant: part }), /e-bike orders only/);

  await db.exec('create role service_role');
  await db.exec(await migration('20240101000173_gateway_delivery_pricing.sql'));
  await db.exec(await migration('20240101000174_delivery_quote_service_permissions.sql'));
  await db.exec(`
    set role service_role;
    select v.id, p.product_type, p.active
    from public.product_variants v join public.products p on p.id = v.product_id
    where v.active and p.active;
    select * from public.delivery_pricing where id = 1;
    select name, latitude, longitude from public.delivery_gateways where is_active;
    reset role;
  `);
  const outsideQuote = randomUUID();
  const caviteQuote = randomUUID();
  await db.query(`
    insert into public.delivery_quotes
      (id, customer_id, address, has_ebike, fee_minor, gateway_name, distance_km, latitude, longitude, estimated)
    values
      ($1, auth.uid(), '["Street","Province","City","Barangay",""]', true, 64000, 'Test gateway', 3.6, 14.5, 121, true),
      ($2, auth.uid(), '["Street","Province","City","Barangay",""]', false, 0, null, null, 14.28, 120.87, false)
  `, [outsideQuote, caviteQuote]);
  const outside = await checkout({ ...onlineAccount, timing: 'full', delivery: true, mixed: true, deliveryQuoteId: outsideQuote });
  assert.equal(outside.delivery_fee_minor, 64000);
  assert.equal(outside.online_due_minor, 174000);
  assert.equal(outside.delivery_gateway_name, 'Test gateway');
  assert.equal(outside.delivery_distance_km, 3.6);
  assert.equal(outside.delivery_latitude, 14.5);
  assert.equal(outside.delivery_longitude, 121);
  assert.equal(outside.delivery_distance_estimated, true);
  const cavite = await checkout({ method: 'cash', variant: part, delivery: true, deliveryQuoteId: caviteQuote });
  assert.equal(cavite.delivery_fee_minor, 0);
  assert.equal(cavite.delivery_distance_km, null);
  assert.equal(cavite.delivery_latitude, 14.28);
  assert.equal(cavite.delivery_longitude, 120.87);
  await assert.rejects(checkout({ method: 'cash', variant: part, delivery: true, deliveryQuoteId: outsideQuote }), /delivery quote expired/);
  await assert.rejects(checkout({ method: 'cash', delivery: true, deliveryQuoteId: outsideQuote, address: 'Different street' }), /delivery quote expired/);
  await assert.rejects(checkout({ method: 'cash', delivery: true }), /delivery quote expired/);
  const otherCustomer = randomUUID();
  await db.query('insert into public.users values ($1)', [otherCustomer]);
  await db.query('update public.delivery_quotes set customer_id = $1 where id = $2', [otherCustomer, outsideQuote]);
  await assert.rejects(checkout({ method: 'cash', delivery: true, deliveryQuoteId: outsideQuote }), /delivery quote expired/);
  await db.query('update public.delivery_quotes set customer_id = auth.uid() where id = $1', [outsideQuote]);
  await db.query('update public.delivery_quotes set expires_at = now() where id = $1', [outsideQuote]);
  await assert.rejects(checkout({ method: 'cash', delivery: true, deliveryQuoteId: outsideQuote }), /delivery quote expired/);
  await db.exec(await migration('20240101000175_optional_pickup_address.sql'));
  assert.equal((await checkout({ ...onlineAccount, timing: 'full', noAddress: true })).delivery_fee_minor, 0);
  assert.equal((await checkout({ method: 'home_credit', noAddress: true })).address_line1, null);
  await assert.rejects(checkout({ method: 'cash', delivery: true, noAddress: true }), /Complete the address/);
  await db.exec(await migration('20240101000176_single_branch_storefront_checkout.sql'));
  assert.equal((await checkout({ ...onlineAccount, timing: 'full', itemBranch: branch })).branch_id, branch);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'full', itemBranch: branch, noAddress: true }), /Complete the address/);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'full', itemBranch: randomUUID() }), /Pickup must use the same branch/);
  await assert.rejects(checkout({ ...onlineAccount, timing: 'full', itemBranch: branch, mixed: true, secondBranch: randomUUID() }), /one branch/);
  const deliveryOrder = await checkout({ method: 'cash', variant: part, delivery: true, deliveryQuoteId: caviteQuote, itemBranch: branch });
  assert.equal(deliveryOrder.branch_id, branch);
  await assert.rejects(checkout({ method: 'cash', variant: part, delivery: true, deliveryQuoteId: caviteQuote, itemBranch: randomUUID() }), /No branch/);
  await db.exec("alter table public.order_documents add column verification_status text not null default 'pending'");
  if (legacyZoneFees) {
    const { rows: [{ body }] } = await db.query(`
      select pg_get_functiondef(
        'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
      ) as body
    `);
    await db.exec(body
      .replace("if v_kind not in ('payment_proof', 'identity')", "IF  v_kind NOT IN ('payment_proof','identity')")
      .replace('v_identity_count integer;', 'v_identity_count  INTEGER;')
      .replaceAll('\n', '\r\n'));
  }
  await db.exec(await migration('20240101000183_checkout_identity_selfies.sql'));
  selfieRequired = true;
  const readFaceResult = async (id) => {
    const { rows: [selfie] } = await db.query(
      "select face_match_status, face_match_score, verification_status from public.order_documents where order_id = $1 and kind = 'selfie'", [id],
    );
    return selfie;
  };
  const options = { ...onlineAccount, timing: 'full', itemBranch: branch };
  const matched = await checkout(options);
  assert.deepEqual(await readFaceResult(matched.id), {
    face_match_status: 'face_verified', face_match_score: 91, verification_status: 'pending',
  });
  const flagged = await checkout({ ...options, faceMatchScore: null });
  assert.deepEqual(await readFaceResult(flagged.id), {
    face_match_status: 'manual_review', face_match_score: null, verification_status: 'pending',
  });
  await assert.rejects(checkout({ ...options, faceMatchScore: 101 }), /selfie comparison score is invalid/);
  await assert.rejects(checkout({ ...options, includeSelfie: false }), /required identity documents/);
  const replacementPath = user + '/' + randomUUID() + '.jpg';
  await db.query("update public.order_documents set object_path = $2 where order_id = $1 and kind = 'identity'",
    [matched.id, replacementPath]);
  assert.deepEqual(await readFaceResult(matched.id), {
    face_match_status: 'manual_review', face_match_score: null, verification_status: 'pending',
  });
}

test('checkout preserves payment behavior when upgrading from separate delivery zone rates', (t) => verifyCheckout(t, false));
test('checkout upgrades from the original flat delivery zone lookup', (t) => verifyCheckout(t, true));
