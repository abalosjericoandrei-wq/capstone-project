import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { checkoutFaceInFrame, checkoutFrameSharpness } from '../lib/checkout-camera-frame.ts';

test('frame quality distinguishes sharp edges and requires the selfie to be centered', () => {
  const width = 30;
  const height = 30;
  const frame = (pixel) => ({
    width, height,
    data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) => pixel(Math.floor(index / 4))),
  });
  assert.equal(checkoutFrameSharpness(frame(() => 100)), 0);
  assert(checkoutFrameSharpness(frame((index) => index % width < width / 2 ? 0 : 255)) > 70);
  const centered = { x: 30, y: 25, width: 40, height: 50 };
  assert.equal(checkoutFaceInFrame(centered, 100, 100, true), true);
  assert.equal(checkoutFaceInFrame({ ...centered, x: 0 }, 100, 100, true), false);
  assert.equal(checkoutFaceInFrame({ ...centered, x: 2 }, 100, 100, false), true);
  assert.equal(checkoutFaceInFrame({ ...centered, x: -2 }, 100, 100, false), false);
});

test('only staff with visible orders can read submitted ID or selfie images', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema storage;
    create table public.order_documents (object_path text, kind text);
    create table storage.objects (bucket_id text, name text);
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select case $1 when 'admin.access' then current_setting('test.staff', true) = 'yes'
                        when 'orders.read' then current_setting('test.read', true) = 'yes'
                        else false end $$;
    alter table storage.objects enable row level security;
    alter table public.order_documents enable row level security;
    grant usage on schema storage to authenticated;
    grant select on storage.objects, public.order_documents to authenticated;
    create policy existing_access on storage.objects for select to authenticated using (true);
    create policy existing_order_access on public.order_documents for select to authenticated
      using (current_setting('test.order_visible', true) = 'yes');
    insert into public.order_documents values ('id.jpg', 'identity'), ('selfie.jpg', 'selfie'), ('proof.jpg', 'payment_proof');
    insert into storage.objects select 'njet-order-documents', name
      from unnest(array['id.jpg','selfie.jpg','proof.jpg','pending.jpg']) as files(name);
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000184_private_checkout_identity_images.sql', import.meta.url), 'utf8'));
  const names = async () => (await db.query('select name from storage.objects order by name')).rows.map(({ name }) => name);
  await db.exec("set role authenticated; set test.order_visible = 'yes'; set test.read = 'yes'");
  assert.deepEqual(await names(), ['pending.jpg', 'proof.jpg']);
  await db.exec("set test.staff = 'yes'; set test.read = 'no'");
  assert.deepEqual(await names(), ['pending.jpg', 'proof.jpg']);
  await db.exec("set test.read = 'yes'; set test.order_visible = 'no'");
  assert.deepEqual(await names(), ['pending.jpg', 'proof.jpg']);
  await db.exec("set test.order_visible = 'yes'");
  assert.deepEqual(await names(), ['id.jpg', 'pending.jpg', 'proof.jpg', 'selfie.jpg']);
});
