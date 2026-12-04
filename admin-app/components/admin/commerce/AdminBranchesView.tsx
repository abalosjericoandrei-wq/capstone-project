'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { BranchesContent } from '@/components/admin/commerce/BranchesContent';

export function AdminBranchesView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.branchesRead))) return null;
  return (
    <div className="space-y-6">
      <header>
        <AdminPageHeader eyebrow="Locations & Delivery" title="Branches" subtitle="Manage customer pickup locations and branch details." />
      </header>
      <BranchesContent />
    </div>
  );
}
