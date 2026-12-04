'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { UsersContent } from '@/components/rbac/UsersContent';

export function AdminUsersView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.usersRead))) return null;
  return (
    <div className="space-y-6">
      <div>
        <AdminPageHeader eyebrow="Administration" title="Users" subtitle="Review accounts and their assigned roles." />
      </div>
      <UsersContent />
    </div>
  );
}
