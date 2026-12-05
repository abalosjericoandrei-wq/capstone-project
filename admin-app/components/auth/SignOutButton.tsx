'use client';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';

export function SignOutButton() {
  const { isSigningOut, signOut } = useAuth();

  return (
    <Button type="button" variant="outline" disabled={isSigningOut} aria-busy={isSigningOut} onClick={() => void signOut()}>
      {isSigningOut ? 'Signing out\u2026' : 'Sign out'}
    </Button>
  );
}
