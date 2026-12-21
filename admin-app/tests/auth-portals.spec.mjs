import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { isAdminDestination } from '../lib/customer-routes.ts';
import { authCookieKey, isAuthCookie, isSessionCookie, withAuthDeadline } from '../data/auth/session-lifecycle.ts';

const aliases = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/customer-routes') {
      return nextResolve(new URL('../lib/customer-routes.ts', import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { portalSignInDestination } = await import('../lib/permissions.ts');
aliases.deregister();

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const require = createRequire(import.meta.url);
const { unstable_doesMiddlewareMatch } = require('next/experimental/testing/server');
const proxySource = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
const config = runInNewContext('(' + proxySource.split('export const config = ')[1].trim().replace(/;$/, '') + ')');
const matches = (url, headers) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url, headers });

test('portal GETs and their sign-in actions skip Proxy while protected pages still match', () => {
  for (const path of ['/login', '/login/?redirect=%2Forders', '/secret/login', '/secret/login/?redirect=%2Fadmin']) {
    assert.equal(matches(path), false, path);
    assert.equal(matches(path, { 'next-action': 'action' }), false, path);
  }
  for (const path of ['/admin', '/admin/products?tab=stocks', '/admin/login', '/admin/login/details', '/admin/login-notice', '/orders/1', '/checkout', '/verify-authenticator']) {
    assert.equal(matches(path), true, path);
  }
  assert.equal(matches('/register'), false);
  assert.equal(matches('/register', { 'next-action': 'action' }), true);
  assert.equal(matches('/shop'), false);
  assert.equal(matches('/shop', { 'next-action': 'action' }), true);
  for (const path of ['/api/admin/order-document', '/api/admin/crm/follow-ups', '/api/support-chat/messenger-image']) {
    assert.equal(matches(path), false, path);
  }
  assert.equal(matches('/_next/image'), false);
});

test('portal destinations enforce account scope, preserve safe redirects and avoid login loops', () => {
  const staff = { scope: 'staff', permissions: ['admin.access', 'storefront.access'] };
  const customer = { scope: 'customer', permissions: ['storefront.access'] };
  assert.equal(portalSignInDestination('customer', staff, '/admin/products'), null);
  assert.equal(portalSignInDestination('staff', customer, '/admin/products'), null);
  assert.equal(portalSignInDestination('staff', { ...customer, permissions: ['admin.access'] }, null), null);
  assert.equal(portalSignInDestination('staff', staff, '/admin/products?tab=stocks#inventory'), '/admin/products?tab=stocks#inventory');
  assert.equal(portalSignInDestination('staff', staff, '/admin/login'), '/admin');
  assert.equal(portalSignInDestination('staff', staff, '/secret/login'), '/admin');
  assert.equal(portalSignInDestination('staff', staff, '/orders'), '/admin');
  assert.equal(portalSignInDestination('customer', customer, '/orders?status=open'), '/orders?status=open');
  assert.equal(portalSignInDestination('customer', customer, '/admin/products'), '/');
  assert.equal(isAdminDestination('/admin/products?tab=stocks'), true);
  assert.equal(isAdminDestination('/orders?status=open'), false);
});

test('logout cookie matching includes only this project session chunks and PKCE cookies', () => {
  const key = authCookieKey('https://project.supabase.co');
  assert.equal(key, 'sb-project-auth-token');
  for (const name of [key, key + '.0', key + '.31']) assert.equal(isSessionCookie(name, key), true);
  for (const name of [key + '-code-verifier', key + '-flows-code-verifier.1', key + '-flow-pending123-code-verifier']) {
    assert.equal(isAuthCookie(name, key), true);
    assert.equal(isSessionCookie(name, key), false);
  }
  for (const name of ['sb-another-auth-token.0', key + '-other', key + '.0.x']) {
    assert.equal(isAuthCookie(name, key), false);
  }
});

test('a stalled auth request cannot hold browser navigation beyond 1.5 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const never = new Promise(() => {});
  let settled = false;
  const pending = withAuthDeadline(never).then(() => { settled = true; });
  t.mock.timers.tick(1499);
  await Promise.resolve();
  assert.equal(settled, false);
  t.mock.timers.tick(1);
  await pending;
  assert.equal(settled, true);
  assert.equal(await withAuthDeadline(Promise.resolve('ready')), 'ready');
});
