import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('discount broadcasts carry no private data and coupon preview rechecks availability', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema realtime;
    grant usage on schema realtime to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.customer_id', true), '')::uuid
    $$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$ select $1 = 'storefront.access' $$;
    create function realtime.topic() returns text language sql as $$ select current_setting('test.topic', true) $$;
    create table realtime.messages (extension text);
    insert into realtime.messages values ('broadcast');
    alter table realtime.messages enable row level security;
    grant select on realtime.messages to anon, authenticated;
    create table realtime.sent (payload jsonb, event text, topic text, private boolean);
    create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$
      insert into realtime.sent values ($1,$2,$3,$4)
    $$;
    create table public.products (id uuid, active boolean, category_id uuid);
    create table public.product_variants (id uuid, product_id uuid, active boolean,
      price_minor integer, reservation_minor integer, home_credit_downpayment_minor integer);
    create table public.product_discounts (id uuid, name text, coupon_code text, discount_type text,
      value integer, active boolean, starts_at timestamptz, ends_at timestamptz, max_redemptions int);
    create table public.product_discount_targets (discount_id uuid, product_variant_id uuid, product_category_id uuid);
    create table public.product_discount_redemptions (discount_id uuid, customer_id uuid, normalized_phone text, status text);
    insert into public.products values ('${id(1)}', true, '${id(2)}');
    insert into public.product_variants values ('${id(3)}', '${id(1)}', true, 10000, 0, 0);
  `);
  const migration = file => readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
  await db.exec(await migration('20240101000086_product_discount_pricing.sql'));
  await db.exec(await migration('20240101000192_live_product_discounts.sql'));
  await db.exec(`
    insert into public.product_discounts values
      ('${id(4)}','Coupon','SPRING','fixed',1000,true,null,now() + interval '5 minutes',1),
      ('${id(5)}','Scheduled sale',null,'fixed',100,true,now() + interval '10 minutes',null,null);
    insert into public.product_discount_targets values ('${id(4)}','${id(3)}',null);
    update public.product_discounts set value = 1500 where id = '${id(4)}';
  `);

  const assertSignals = async (count) => {
    const { rows } = await db.query('select * from realtime.sent');
    assert.equal(rows.length, count);
    for (const row of rows) assert.deepEqual(row, {
      payload: {}, event: 'discounts_changed', topic: 'storefront:discounts', private: true,
    });
  };
  await assertSignals(3);

  const preview = () => db.query("select public.preview_storefront_coupon($1::jsonb, 'SPRING') as quote", [
    JSON.stringify([{ variant_id: id(3), quantity: 1 }]),
  ]);
  await db.exec("set role anon; set test.topic = 'storefront:discounts'");
  assert.equal((await db.query('select * from realtime.messages')).rows.length, 1);
  await db.exec("set test.topic = 'support-chat:private'");
  assert.equal((await db.query('select * from realtime.messages')).rows.length, 0);
  await assert.rejects(preview(), /permission denied/);
  const next = (await db.query('select public.storefront_discount_next_change() as delay')).rows[0].delay;
  assert(next > 9 * 60_000 && next <= 10 * 60_000);

  await db.exec(`set role authenticated; set test.customer_id = '${id(6)}'`);
  const quote = (await preview()).rows[0].quote;
  assert.equal(quote.rows[0].unit_price_minor, 8500);
  assert(quote.expiresInMs > 0);
  await db.exec(`reset role; insert into public.product_discount_redemptions values ('${id(4)}','${id(7)}',null,'reserved');`);
  await assertSignals(4);
  await db.exec('set role authenticated');
  await assert.rejects(preview(), /redemption limit/);
  await db.exec("reset role; update public.product_discount_redemptions set status = 'redeemed'");
  await assertSignals(4);
  await db.exec("update public.product_discount_redemptions set status = 'released'");
  await assertSignals(5);
  await db.exec('set role authenticated');
  assert.equal((await preview()).rows[0].quote.rows[0].unit_price_minor, 8500);
  await db.exec("reset role; update public.product_discounts set ends_at = now() - interval '1 second' where coupon_code = 'SPRING'; set role authenticated");
  await assert.rejects(preview(), /invalid or inactive/);
});
