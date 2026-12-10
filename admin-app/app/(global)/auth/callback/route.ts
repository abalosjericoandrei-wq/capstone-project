import { addSignInNotice } from '@/lib/auth-sign-in-notice';
import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient, discardSignIn } from '@/data/supabase/server';
import { queueWelcomeEmail } from '@/data/email/welcome-email';
import { authenticatorVerificationPath, needsAuthenticatorVerification } from '@/data/auth/mfa';
import { portalSignInDestination } from '@/lib/permissions';
import { LOGIN_PATHS, normalizeAuthDestination } from '@/lib/customer-routes';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const portal = searchParams.get('portal') === 'staff' ? 'staff' : 'customer';
  const destinationFromQuery = normalizeAuthDestination(searchParams.get('next'));
  function loginUrl(params: Record<string, string>) {
    const query = new URLSearchParams(params);
    if (destinationFromQuery) query.set('redirect', destinationFromQuery);
    return new URL(LOGIN_PATHS[portal] + '?' + query, origin);
  }
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;

  const supabase = await createClient();

  let authenticated = false;
  try {
    let isRecovery = false;

    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      authenticated = !error;
      isRecovery = authenticated && 'redirectType' in data && data.redirectType === 'recovery';
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type,
      });
      authenticated = !error;
      isRecovery = authenticated && type === 'recovery';
    }

    if (authenticated) {
      const isOAuthCallback = Boolean(code) && !isRecovery;
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) throw new Error('Auth callback did not establish a session.');
      if (isRecovery) return NextResponse.redirect(new URL('/reset-password', origin));

      const emailIdentity = user?.identities?.find(
        (identity) => identity.provider === 'email'
      );
      const googleIdentity = user?.identities?.find(
        (identity) => identity.provider === 'google'
      );

      let profile: {
        scope: 'staff' | 'customer';
        is_full_access: boolean;
        permissions: string[];
      } | null = null;

      if (user) {
        const { data } = await supabase
          .from('user_profiles')
          .select('scope, is_full_access, permissions')
          .eq('id', user.id)
          .single();
        profile = data;
      }

      if (type === 'signup' && profile?.scope === 'staff') {
        await discardSignIn(supabase);
        return NextResponse.redirect(loginUrl({ notice: 'staff_email_verified' }));
      }

      const destination = portalSignInDestination(portal, profile, destinationFromQuery);
      if (!destination) {
        await discardSignIn(supabase);
        const error = profile?.scope === 'staff' || portal === 'staff' ? 'wrong_login_portal' : 'auth_callback_failed';
        return NextResponse.redirect(loginUrl({ error }));
      }

      if (isOAuthCallback && emailIdentity && googleIdentity) {
        try {
          await supabase.auth.unlinkIdentity(googleIdentity);
        } finally {
          await discardSignIn(supabase);
        }

        return NextResponse.redirect(loginUrl({ error: 'oauth_password_signin_required' }));
      }

      if (profile?.scope === 'customer') {
        // OAuth sign-in also uses this callback. Only welcome newly created Google accounts.
        const accountAge = Date.now() - Date.parse(user.created_at);
        const newGoogleAccount = isOAuthCallback && !emailIdentity && googleIdentity &&
          accountAge >= 0 && accountAge < 5 * 60_000;
        if ((!code && type === 'signup') || newGoogleAccount) queueWelcomeEmail(user);
      }

      if (await needsAuthenticatorVerification(supabase.auth, user)) {
        return NextResponse.redirect(new URL(authenticatorVerificationPath(destination), origin));
      }

      const destinationUrl = new URL(destination, origin);
      return NextResponse.redirect(isOAuthCallback ? addSignInNotice(destinationUrl) : destinationUrl);
    }
  } catch {
    if (authenticated) await discardSignIn(supabase);
  }

  return NextResponse.redirect(loginUrl({ error: 'auth_callback_failed' }));
}
