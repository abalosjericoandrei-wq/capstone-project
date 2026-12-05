import { createServerClient } from '@supabase/ssr';
import { authCookieKey, isAuthCookie, withAuthDeadline } from '@/data/auth/session-lifecycle';
import { cookies } from 'next/headers';
import type { Database } from '@/types/database';

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing Supabase environment variables. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) in .env.local.'
    );
  }

  return { url, key };
}

export async function createClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabaseConfig();

  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component. Safe to ignore when the
          // proxy refreshes the session.
        }
      },
    },
  });
}
export async function discardSignIn(client: Awaited<ReturnType<typeof createClient>>) {
  try {
    await withAuthDeadline(client.auth.signOut({ scope: 'local' }));
  } catch {
    // Clear the local session even when the revocation request fails.
  } finally {
    const cookieStore = await cookies();
    const key = authCookieKey(getSupabaseConfig().url);
    for (const { name } of cookieStore.getAll()) {
      if (isAuthCookie(name, key)) cookieStore.set(name, '', { path: '/', maxAge: 0 });
    }
  }
}
