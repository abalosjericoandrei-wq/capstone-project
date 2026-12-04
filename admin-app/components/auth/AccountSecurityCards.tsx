import { AuthenticatorSettings } from '@/components/auth/AuthenticatorSettings';
import { ChangePasswordForm } from '@/components/auth/ChangePasswordForm';
import type { User } from '@supabase/supabase-js';

export function AccountSecurityCards({ factors }: { factors: User['factors'] }) {
  const verifiedFactors = factors?.filter(({ factor_type, status }) => factor_type === 'totp' && status === 'verified') ?? [];

  return (
    <>
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="security-heading">
        <h2 id="security-heading" className="text-lg font-semibold">Change password</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">
          Choose a strong password you don&apos;t use anywhere else.
        </p>
        <ChangePasswordForm />
      </section>
      <AuthenticatorSettings initialFactors={verifiedFactors.map(({ id }) => id)} />
    </>
  );
}
