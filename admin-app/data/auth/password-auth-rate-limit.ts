import 'server-only';

import { isIP } from 'node:net';
import { headers } from 'next/headers';
import { createServiceClient } from '@/data/supabase/service';

export async function beginPasswordLogin(email: string) {
  const requestHeaders = await headers();
  const candidates = process.env.VERCEL === '1'
    ? [requestHeaders.get('x-vercel-forwarded-for'), requestHeaders.get('x-forwarded-for'), requestHeaders.get('x-real-ip')]
    : [requestHeaders.get('x-real-ip'), requestHeaders.get('x-forwarded-for')?.split(',').at(-1)];
  const ip = candidates.map((value) => value?.trim()).find((value) => value && isIP(value));
  const { data, error } = await createServiceClient().rpc('begin_password_login', {
    p_email: email, p_ip: ip ?? null,
  });
  if (error) throw error;
  return data;
}

export async function finishPasswordLogin(id: string, outcome: 'success' | 'failed' | 'ignored') {
  try {
    const { error } = await createServiceClient().rpc('finish_password_login', {
      p_attempt_id: id, p_outcome: outcome,
    });
    if (error) throw error;
  } catch {
    console.warn('Could not finalize password login rate-limit record.');
  }
}

export async function reservePasswordReset(email: string) {
  const { data, error } = await createServiceClient().rpc('reserve_password_reset', { p_email: email });
  if (error) throw error;
  return data;
}
