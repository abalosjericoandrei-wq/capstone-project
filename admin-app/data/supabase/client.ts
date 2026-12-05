'use client';

import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { authCookieKey, isAuthCookie, isSessionCookie } from '@/data/auth/session-lifecycle';
import type { Database } from '@/types/database';

let signingOut = false;

export function beginBrowserSignOut() {
  signingOut = true;
}

export function clearBrowserAuthCookies() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return;
  const key = authCookieKey(url);
  for (const { name } of parseCookieHeader(document.cookie)) {
    if (isAuthCookie(name, key)) {
      document.cookie = serializeCookieHeader(name, '', { path: '/', maxAge: 0 });
    }
  }
}

export function hasBrowserSessionCookie() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return false;
  const key = authCookieKey(url);
  return parseCookieHeader(document.cookie).some(({ name }) => isSessionCookie(name, key));
}

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing Supabase environment variables. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) in .env.local.'
    );
  }

  return createBrowserClient<Database>(url, key, typeof document === 'undefined' ? undefined : {
    global: {
      fetch(input, init) {
        // Keep the direct Supabase revocation request alive during navigation.
        const url = new URL(input instanceof Request ? input.url : input, window.location.origin);
        return fetch(input, signingOut && url.pathname.endsWith('/auth/v1/logout')
          ? { ...init, keepalive: true }
          : init);
      },
    },
    cookies: {
      getAll: () => parseCookieHeader(document.cookie),
      setAll(cookies) {
        const storageKey = authCookieKey(url);
        for (const { name, value, options } of cookies) {
          if (signingOut && isAuthCookie(name, storageKey) && options.maxAge !== 0) continue;
          document.cookie = serializeCookieHeader(name, value, options);
        }
      },
    },
  });
}