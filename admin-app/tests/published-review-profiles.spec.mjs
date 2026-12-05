import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('published review cards redact anonymous identities and admin status changes preserve review content', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;

    create schema auth;
    create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$
      select coalesce(current_setting('test.moderator', true) = 'yes', false)
    $$;
    create table public.products (id uuid primary key, name text);
    insert into public.products values ('00000000-0000-4000-8000-000000000003', 'Cruiser');
    create table public.users (id uuid primary key, full_name text, avatar_url text);
    create table public.order_items (id uuid primary key, variant_name text);
    create table public.product_reviews (
      id uuid primary key, rating smallint, comment text, created_at timestamptz default now(),
      reviewed_at timestamptz, reviewed_by uuid, updated_at timestamptz,
      customer_id uuid, product_id uuid, order_item_id uuid, is_anonymous boolean, status text
    );
    create function public.published_product_reviews(uuid, integer, integer) returns integer
    language sql as $$ select 1 $$;

    insert into public.users values (
      '00000000-0000-4000-8000-000000000001', 'Jerico Andrei', 'https://example.test/avatar.png'
    );
    insert into public.order_items values ('00000000-0000-4000-8000-000000000002', 'Red');
    insert into public.product_reviews (id, rating, customer_id, product_id, order_item_id, is_anonymous, status, comment)
    select gen_random_uuid(), 5, u.id, '00000000-0000-4000-8000-000000000003', i.id, v.anonymous, v.status, 'Customer feedback'
    from public.users u cross join public.order_items i
    cross join (values (true, 'published'), (false, 'published'), (false, 'pending'), (false, 'rejected')) v(anonymous, status);
  `);
  const migration = new URL('../supabase/migrations/20240101000109_published_review_profiles.sql', import.meta.url);
  await db.exec(await readFile(migration, 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000143_preserve_published_review_ratings.sql', import.meta.url), 'utf8'));
  await db.exec('set role anon');
  const { rows } = await db.query(`
    select reviewer_name, reviewer_avatar_url, is_anonymous, variant_name
    from public.published_product_reviews('00000000-0000-4000-8000-000000000003', 10, 0)
    order by is_anonymous
  `);
  assert.deepEqual(rows, [
    { reviewer_name: 'Jerico Andrei', reviewer_avatar_url: 'https://example.test/avatar.png', is_anonymous: false, variant_name: 'Red' },
    { reviewer_name: null, reviewer_avatar_url: null, is_anonymous: true, variant_name: 'Red' },
  ]);

  await db.exec('reset role');
  const original = await readFile(new URL('../supabase/migrations/20240101000092_product_reviews.sql', import.meta.url), 'utf8');
  await db.exec(original.slice(original.indexOf('create or replace function public.admin_product_reviews('),
    original.indexOf('revoke all on function public.published_product_rating_summary')));
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000191_admin_review_status_tabs.sql', import.meta.url), 'utf8'));

  const pending = (await db.query("select id from public.product_reviews where status = 'pending'")).rows[0].id;
  const rejected = (await db.query("select id from public.product_reviews where status = 'rejected'")).rows[0].id;
  const page = (status) => db.query('select review_id, rating, comment, reviewed_at from public.admin_product_reviews(10, 0, $1)', [status]);
  const decision = (id, target, source) => db.query('select public.moderate_product_review($1,$2,$3)', [id,target,source]);
  const visible = () => db.query("select count(*)::int as count from public.published_product_reviews('00000000-0000-4000-8000-000000000003', 10, 0)");

  await db.exec('set role anon');
  await assert.rejects(page('rejected'), /permission denied/);
  assert.equal((await visible()).rows[0].count, 2);
  await db.exec('set role authenticated');
  await assert.rejects(page('pending'), /do not have permission/);
  await assert.rejects(decision(pending, 'published', 'pending'), /do not have permission/);
  await db.exec("set test.moderator = 'yes'");
  assert.equal((await page('pending')).rows[0].review_id, pending);
  assert.equal((await page('published')).rows.length, 2);
  assert.equal((await page('rejected')).rows[0].review_id, rejected);

  await decision(pending, 'rejected', 'pending');
  assert.equal((await page('pending')).rows.length, 0);
  const rejectedReview = (await page('rejected')).rows.find(row => row.review_id === pending);
  assert.equal(rejectedReview.rating, 5);
  assert.equal(rejectedReview.comment, 'Customer feedback');
  assert(rejectedReview.reviewed_at);
  assert.equal((await visible()).rows[0].count, 2);
  await assert.rejects(decision(pending, 'published', 'pending'), /review changed/);
  await decision(pending, 'published', 'rejected');
  assert.equal((await visible()).rows[0].count, 3);
  await decision(pending, 'rejected', 'published');
  assert.equal((await visible()).rows[0].count, 2);
});
