'use client';

import { useSearchParams } from 'next/navigation';
import { isValidUuid } from '@/lib/rbac';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { OrderSalesReport } from '@/components/admin/reports/OrderSalesReport';

export function AdminReportsView({ logoUrl }: { logoUrl: string | null }) {
  const requestedBranch = useSearchParams().get("branch");
  const branchId = requestedBranch && isValidUuid(requestedBranch) ? requestedBranch : null;
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.ordersRead))) return null;

  return (
    <div className="space-y-6">
      <header className="print:hidden">
        <AdminPageHeader eyebrow="Sales & Inventory" title="Sales report" subtitle="Review completed order sales, verified collections, cost-backed profit, and outstanding balances." />
      </header>
      <OrderSalesReport
        key={branchId ?? "all"}
        initialBranchId={branchId}
        logoUrl={logoUrl}
        userId={profile.id}
        canManage={hasPermission(profile, PERMISSIONS.ordersManage)}
      />
    </div>
  );
}
