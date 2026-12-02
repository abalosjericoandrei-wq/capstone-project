'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { RolesContent } from '@/components/rbac/RolesContent';

export function AdminRolesView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.rolesRead))) return null;
  return (
    <div className="space-y-6">
      <div>
        <AdminPageHeader eyebrow="Administration" title="Roles" subtitle="Review roles and their permissions." />
      </div>
      <RolesContent />
    </div>
  );
}
