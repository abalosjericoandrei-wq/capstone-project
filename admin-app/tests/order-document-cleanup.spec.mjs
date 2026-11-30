
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const cancelled = '00000000-0000-4000-8000-000000000001';
const expiring = '00000000-0000-4000-8000-000000000002';
const historical = '00000000-0000-4000-8000-000000000003';
const completed = '00000000-0000-4000-8000-000000000004';

test('terminal order transitions unlink private files, restrict reads, and queue retriable cleanup', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create schema cron;
    create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select on storage.objects to authenticated;
    create policy storefront_read on storage.objects for select to authenticated using (true);
    create table public.orders (id uuid primary key, status text);
    create table public.order_documents (order_id uuid, object_path text unique);
    insert into public.orders values ('${cancelled}', 'confirmed'), ('${expiring}', 'awaiting_payment'),
      ('${historical}', 'cancelled'), ('${completed}', 'completed');
    insert into public.order_documents values ('${cancelled}', 'id.jpg'), ('${cancelled}', 'proof.jpg'),
      ('${expiring}', 'expired.jpg'), ('${historical}', 'missing.jpg'), ('${completed}', 'retained.jpg');
    insert into storage.objects values ('njet-order-documents', 'id.jpg'), ('njet-order-documents', 'proof.jpg'),
      ('njet-order-documents', 'expired.jpg'), ('njet-order-documents', 'retained.jpg'),
      ('another-bucket', 'id.jpg');
  `);
  const migration = new URL('../supabase/migrations/20240101000155_purge_terminal_order_documents.sql', import.meta.url);
  const sql = await readFile(migration, 'utf8');
  await db.exec(sql.replace('create extension if not exists pg_net with schema extensions;', ''));
  await db.query("update orders set status = 'cancelled' where id = $1", [cancelled]);
  await db.query("update orders set status = 'expired' where id = $1", [expiring]);
  await db.query("update orders set status = 'cancelled' where id = $1", [cancelled]);
  assert.deepEqual((await db.query('select object_path from order_documents')).rows, [{ object_path: 'retained.jpg' }]);
  assert.deepEqual((await db.query('select object_path from order_document_cleanup order by object_path')).rows,
    ['expired.jpg', 'id.jpg', 'missing.jpg', 'proof.jpg'].map((object_path) => ({ object_path })));
  await assert.rejects(db.query("insert into order_documents values ($1, 'id.jpg')", [completed]), /Upload a new file/);

  await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from public.claim_order_document_cleanup()'), { code: '42501' });
  assert.deepEqual((await db.query('select bucket_id, name from storage.objects order by bucket_id')).rows, [
    { bucket_id: 'another-bucket', name: 'id.jpg' },
    { bucket_id: 'njet-order-documents', name: 'retained.jpg' },
  ]);
  await db.exec('set role service_role');
  const batch = (await db.query('select * from public.claim_order_document_cleanup($1)', [cancelled])).rows;
  assert.deepEqual(batch.map(({ object_path }) => object_path).sort(), ['id.jpg', 'proof.jpg']);
  assert.deepEqual((await db.query('select * from public.claim_order_document_cleanup($1)', [cancelled])).rows, []);
  await db.query('delete from public.order_document_cleanup where id = $1', [batch[0].id]);
  await db.exec('reset role; update public.order_document_cleanup set next_attempt_at = now()');
  const retry = (await db.query('select object_path from public.claim_order_document_cleanup()')).rows;
  assert.deepEqual(retry.map(({ object_path }) => object_path).sort(),
    ['expired.jpg', 'missing.jpg', batch[1].object_path].sort());
});
