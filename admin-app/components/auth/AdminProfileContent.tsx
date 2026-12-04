'use client';

import { ProfileForm } from '@/components/auth/ProfileForm';
import { useAdminProfile } from '@/components/providers/AdminProvider';

export function AdminProfileContent() {
  const profile = useAdminProfile();

  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Personal information</h2>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">Email:</dt>
          <dd className="font-medium">{profile.email}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">Role:</dt>
          <dd className="font-medium">{profile.role_name}</dd>
        </div>
      </dl>
      <div className="mt-5">
        <ProfileForm profile={profile} />
      </div>
    </section>
  );
}
