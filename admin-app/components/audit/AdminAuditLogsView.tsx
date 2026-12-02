'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { AuditLogsContent } from '@/components/audit/AuditLogsContent';

export function AdminAuditLogsView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.auditLogsRead))) return null;
  return (
    <div className="space-y-6">
      <div>
        <AdminPageHeader eyebrow="Administration" title="Audit logs" subtitle="Review recorded changes. Full-access admins can delete selected entries or clear all logs. Clear and delete actions are not recorded." />
      </div>
      <AuditLogsContent />
    </div>
  );
}
