
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { mapPasswordRateLimit } from '../data/auth/password-auth-errors.ts';

test('maps provider 429 and rate-limit codes for all three password flows', () => {
  for (const [flow, text] of [['login', 'sign-in'], ['signup', 'verification'], ['reset', 'password reset']]) {
    for (const error of [{ status: 429 }, { code: 'over_request_rate_limit' }, { code: 'over_email_send_rate_limit' }]) {
      const result = mapPasswordRateLimit(error, flow);
      assert.equal(result.success, false);
      assert.equal(result.rateLimited, true);
      assert.ok(result.error.includes(text));
      assert.doesNotMatch(result.error, /invalid email or password/i);
    }
    assert.equal(mapPasswordRateLimit({ code: 'invalid_credentials', status: 400 }, flow), null);
  }
});

test('rolling login limits, password reset cooldown, and service-only boundaries', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema cron;
    create table cron.jobs (name text, schedule text, command text);
    create function cron.schedule(text, text, text) returns bigint language sql as $$
      insert into cron.jobs values ($1, $2, $3) returning 1::bigint;
    $$;
  `);
  const file = new URL('../supabase/migrations/20240101000156_password_auth_rate_limits.sql', import.meta.url);
  await db.exec(await readFile(file, 'utf8'));

  const begin = async (email, ip = null) => (await db.query(
    'select public.begin_password_login($1,$2) as id', [email, ip],
  )).rows[0].id;
  const finish = (id, outcome) => db.query('select public.finish_password_login($1,$2)', [id, outcome]);
  const reset = async (email) => (await db.query(
    'select public.reserve_password_reset($1) as accepted', [email],
  )).rows[0].accepted;
  await db.exec('set role authenticated');
  await assert.rejects(begin('person@example.test'), { code: '42501' });
  await assert.rejects(reset('person@example.test'), { code: '42501' });
  await db.exec('set role service_role');

  const parallel = await Promise.all(Array.from({ length: 8 }, () => begin(' Owner@Example.test ')));
  assert.equal(parallel.filter(Boolean).length, 5);
  for (const id of parallel.filter(Boolean)) await finish(id, 'failed');
  assert.equal(await begin('owner@example.test', '192.0.2.1'), null);

  // A success resets that email while retaining failed attempts against the IP.
  const ip = '192.0.2.3';
  for (let i = 0; i < 4; i++) await finish(await begin('valid@example.test', ip), 'failed');
  await finish(await begin('valid@example.test', ip), 'success');
  for (let i = 0; i < 11; i++) {
    const attempt = await begin('other-' + i + '@example.test', ip);
    assert.ok(attempt);
    await finish(attempt, 'failed');
  }
  assert.equal(await begin('another@example.test', ip), null);
  const accountAttempts = await Promise.all(Array.from({ length: 5 }, () => begin('valid@example.test')));
  assert.ok(accountAttempts.every(Boolean));
  await finish(accountAttempts[0], 'ignored');
  assert.ok(await begin('valid@example.test'));

  assert.equal(await reset(' Owner@Example.test '), true);
  assert.equal(await reset('owner@example.test'), false);
  await db.exec("reset role; update public.password_login_attempts set created_at = now() - interval '16 minutes'; update public.password_reset_cooldowns set requested_at = now() - interval '61 seconds'");
  const prune = (await db.query('select command from cron.jobs')).rows[0].command;
  await db.exec(prune);
  assert.equal((await db.query('select count(*)::integer as count from public.password_login_attempts')).rows[0].count, 0);
  await db.exec('set role service_role');
  assert.ok(await begin('owner@example.test', ip));
  assert.equal(await reset('owner@example.test'), true);
});
