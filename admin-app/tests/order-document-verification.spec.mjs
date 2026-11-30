
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const customer = '00000000-0000-4000-8000-000000000001';
const staff = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const order = '00000000-0000-4000-8000-000000000004';
const id = '00000000-0000-4000-8000-000000000005';
const secondId = '00000000-0000-4000-8000-000000000006';
const proof = '00000000-0000-4000-8000-000000000007';
const uploadedAt = '2026-11-29T12:00:00Z';
const replacement = customer + '/00000000-0000-4000-8000-000000000008.jpg';
const replacementProof = customer + '/00000000-0000-4000-8000-000000000009.jpg';

test('reviews and replacements are permission-checked, independent, and gate confirmation', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql as
      $$ select current_setting('test.uid', true)::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select case when $1 = 'orders.manage' then auth.uid() in ('${staff}', '${other}')
        else auth.uid() in ('${customer}', '${other}') end $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as
      $$ select auth.uid() = '${staff}'::uuid $$;
    create table auth.users (id uuid, email text, email_confirmed_at timestamptz);
    create table storage.objects (bucket_id text, name text, metadata jsonb);
    create table public.orders (
      id uuid primary key, customer_id uuid, order_number text, status text, order_source text,
      payment_method text, home_credit_downpayment_due_minor integer, branch_id uuid,
      payment_expires_at timestamptz, payment_reference text, updated_at timestamptz
    );
    create table public.order_items (order_id uuid, product_type text);
    create table public.order_documents (
      id uuid primary key default gen_random_uuid(), order_id uuid, kind text, object_path text unique,
      uploaded_by uuid, created_at timestamptz default now(), content_type text, file_size integer
    );
    insert into auth.users values ('${customer}', 'customer@example.test', now());
    insert into public.orders (id, customer_id, order_number, status, order_source, payment_method)
      values ('${order}', '${customer}', 'NJET-01', 'awaiting_confirmation', 'online', 'online');
    insert into public.order_items values ('${order}', 'ebike');
    insert into public.order_documents (id, order_id, kind, object_path, created_at) values
      ('${id}', '${order}', 'identity', 'old-id', '${uploadedAt}'),
      ('${secondId}', '${order}', 'identity', 'other-id', '${uploadedAt}'),
      ('${proof}', '${order}', 'payment_proof', 'old-proof', '${uploadedAt}');
    insert into storage.objects values
      ('njet-order-documents', '${replacement}', '{"size": "1024", "mimetype": "image/jpeg"}'),
      ('njet-order-documents', '${replacementProof}', '{"size": "1024", "mimetype": "image/jpeg"}');
  `);
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  const old = await readFile(new URL('20240101000034_online_order_payment_window.sql', migrations), 'utf8');
  const start = old.indexOf('create or replace function public.attach_order_payment_proof(');
  await db.exec(old.slice(start, old.indexOf('\n$$;', start) + 4));
  await db.exec(await readFile(new URL('20240101000154_order_document_verification.sql', migrations), 'utf8'));
  const signIn = (user) => db.query("select set_config('test.uid', $1, false)", [user]);
  const review = (document, status, reason = null, version = uploadedAt) => db.query(
    'select * from public.review_order_document($1,$2,$3,$4)', [document, version, status, reason],
  );
  const replaceId = () => db.query('select public.replace_rejected_order_id($1,$2) as previous', [id, replacement]);
  const confirm = () => db.query("update orders set status = 'confirmed' where id = $1", [order]);
  await signIn(customer);
  await assert.rejects(review(id, 'approved'), /not allowed/);
  await signIn(other);
  await assert.rejects(review(id, 'approved'), /unavailable/);
  await assert.rejects(replaceId(), /not accepting/);
  await signIn(staff);
  await assert.rejects(confirm(), /Approve all required ID/);
  await assert.rejects(review(id, 'rejected', '   '), /rejection reason/);
  await review(id, 'rejected', ' Blurry image ');
  await review(secondId, 'approved');
  await review(proof, 'rejected', 'Wrong reference');
  const email = () => db.query(
    'select rejection_reason from public.order_document_rejection_email($1,$2,$3)',
    [id, uploadedAt, 'Blurry image'],
  );
  await db.exec('set role authenticated');
  await assert.rejects(email(), { code: '42501' });
  await db.exec('set role service_role');
  assert.deepEqual((await email()).rows, [{ rejection_reason: 'Blurry image' }]);
  await db.exec('reset role');

  await signIn(customer);
  assert.equal((await replaceId()).rows[0].previous, 'old-id');
  await db.query('select * from public.attach_order_payment_proof($1,$2,$3)', [order, replacementProof, 'corrected']);
  assert.deepEqual((await db.query('select id, verification_status, rejection_reason from order_documents order by id')).rows, [
    { id, verification_status: 'pending', rejection_reason: null },
    { id: secondId, verification_status: 'approved', rejection_reason: null },
    { id: proof, verification_status: 'pending', rejection_reason: null },
  ]);
  assert.deepEqual((await email()).rows, []);
  await signIn(staff);
  await assert.rejects(review(id, 'approved'), /document changed/);
  const versions = (await db.query('select id, created_at from order_documents')).rows;
  const approveReplacement = (document) => review(document, 'approved', null,
    versions.find((row) => row.id === document).created_at);
  await approveReplacement(id);
  await assert.rejects(confirm(), /Approve payment proof/);
  await approveReplacement(proof);
  await confirm();
  await assert.rejects(review(proof, 'rejected', 'Late review'), /unavailable/);
});
