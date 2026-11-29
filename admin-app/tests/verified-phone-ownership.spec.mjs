
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { toUserFriendlyError } from '../data/supabase/user-friendly-errors.ts';

const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const ownerChallenge = '00000000-0000-4000-8000-000000000003';
const otherChallenge = '00000000-0000-4000-8000-000000000004';
const manualOrder = '00000000-0000-4000-8000-000000000005';
const codeHash = 'a'.repeat(64);
const linkedError = 'This mobile number is already linked to another account.';

test('verified phone ownership covers OTP, checkout, and manual order verification', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select '${owner}'::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select $1 in ('orders.manage', 'storefront.access') $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as
      $$ select true $$;
    create table public.users (id uuid primary key);
    create table public.business_settings (id integer primary key);
    create table public.orders (
      id uuid primary key default gen_random_uuid(),
      customer_id uuid references public.users(id),
      contact_number text not null,
      order_source text not null default 'online',
      status text not null default 'awaiting_confirmation',
      branch_id uuid
    );
    insert into public.business_settings values (1);
    insert into public.users values ('${owner}'), ('${other}');
  `);
  for (const file of [
    '20240101000098_checkout_phone_verification_schema.sql',
    '20240101000099_checkout_phone_verification_rpcs.sql',
    '20240101000105_user_saved_address.sql',
    '20240101000149_unique_verified_mobile_numbers.sql',
    '20240101000150_guard_customer_profile_phone_ownership.sql',
  ]) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
  }

  const send = (user, challenge, number) => db.query(
    'select public.create_phone_verification_challenge($1,$2,$3,$4) as accepted',
    [user, challenge, number, codeHash],
  );
  const verify = (user, challenge) => db.query(
    'select * from public.verify_phone_verification_challenge($1,$2,$3)',
    [user, challenge, codeHash],
  );
  const order = (user, phone) => db.query(
    'insert into public.orders (customer_id, contact_number) values ($1,$2) returning contact_number, phone_verification_status',
    [user, phone],
  );

  assert.equal((await send(other, otherChallenge, '09171234567')).rows[0].accepted, true);
  await db.query("update public.phone_verification_challenges set created_at = now() - interval '61 seconds'");
  assert.equal((await send(owner, ownerChallenge, '+639171234567')).rows[0].accepted, true);
  assert.equal((await verify(owner, ownerChallenge)).rows[0].verification_status, 'verified');
  await assert.rejects(send(other, otherChallenge, '09171234567'), { code: '23505', message: linkedError });
  await assert.rejects(verify(other, otherChallenge), { code: '23505', message: linkedError });
  await db.query('update users set phone_number = $1 where id = $2', ['+639171234567', other]);
  await assert.rejects(db.query('update users set phone_verified_at = now() where id = $1', [other]), {
    code: '23505', constraint: 'users_verified_phone_unique',
  });
  assert.deepEqual((await order(owner, '09171234567')).rows[0], {
    contact_number: '+639171234567', phone_verification_status: 'otp_verified',
  });
  await assert.rejects(order(other, '+639171234567'), { code: '23505' });

  await db.query('update business_settings set phone_verification_required = false');
  await assert.rejects(order(other, '09171234567'), { code: '23505' });
  await db.query('insert into orders (id, customer_id, contact_number) values ($1,$2,$3)',
    [manualOrder, other, '09201234567']);
  const pending = await db.query(
    'insert into orders (customer_id, contact_number) values ($1,$2) returning id',
    [owner, '+639201234567'],
  );
  await db.query('select public.mark_order_phone_manually_verified($1)', [manualOrder]);
  await assert.rejects(
    db.query('select public.mark_order_phone_manually_verified($1)', [pending.rows[0].id]),
    { code: '23505', message: linkedError },
  );
  await assert.rejects(send(owner, ownerChallenge, '09201234567'), { code: '23505', message: linkedError });
  await assert.rejects(order(owner, '+639201234567'), { code: '23505' });
  await db.query('update business_settings set phone_verification_required = true');
  await assert.rejects(order(other, '09201234567'), {
    message: 'Verify this mobile number before placing your order.',
  });

  const savePhone = (number) => db.query(
    'select public.save_customer_profile_contact($1,null,null,null,null,null,null,null,null) as saved',
    [number],
  );
  await assert.rejects(savePhone('09201234567'), { code: '23505', message: linkedError });
  assert.equal((await savePhone('09171234567')).rows[0].saved, true);
  assert.ok((await db.query('select phone_verified_at from users where id = $1', [owner])).rows[0].phone_verified_at);
  assert.equal((await savePhone('09189999999')).rows[0].saved, true);
  assert.deepEqual((await db.query('select phone_number, phone_verified_at from users where id = $1', [owner])).rows[0], {
    phone_number: '+639189999999', phone_verified_at: null,
  });
});

test('phone ownership conflicts have a precise customer-facing message', () => {
  assert.equal(toUserFriendlyError({ code: '23505', message: linkedError }, 'Fallback'), linkedError);
  assert.equal(toUserFriendlyError({
    code: '23505',
    message: 'duplicate key value violates unique constraint "users_verified_phone_unique"',
  }, 'Fallback'), linkedError);
});
