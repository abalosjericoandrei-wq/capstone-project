import { authenticatorVerificationPath, needsAuthenticatorVerification } from '@/data/auth/mfa';
import { withAuthDeadline } from '@/data/auth/session-lifecycle';
import { createClient, hasBrowserSessionCookie } from '@/data/supabase/client';
import type { LoginPortal } from '@/lib/customer-routes';
import { portalSignInDestination } from '@/lib/permissions';

export async function existingLoginDestination(portal: LoginPortal, redirect: string | null, signal: AbortSignal) {
  if (!hasBrowserSessionCookie()) return;
  return withAuthDeadline((async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || signal.aborted) return;

    const { data: profile } = await supabase
      .from('user_profiles')
      .select('scope, permissions')
      .eq('id', user.id)
      .abortSignal(signal)
      .maybeSingle();

    const destination = portalSignInDestination(portal, profile, redirect);
    if (!destination || signal.aborted) return;
    return await needsAuthenticatorVerification(supabase.auth, user)
      ? authenticatorVerificationPath(destination)
      : destination;
  })());
}
