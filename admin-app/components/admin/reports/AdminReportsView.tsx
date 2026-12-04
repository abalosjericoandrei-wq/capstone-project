'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { OrderSalesReport } from '@/components/admin/reports/OrderSalesReport';

export function AdminReportsView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.ordersRead))) return null;

  return (
    <div className="space-y-6">
      <header>
        <AdminPageHeader eyebrow="Sales & Inventory" title="Sales report" subtitle="Review completed order sales, verified collections, cost-backed profit, and outstanding balances." />
      </header>
      <OrderSalesReport
        userId={profile.id}
        canManage={hasPermission(profile, PERMISSIONS.ordersManage)}
      />
    </div>
  );
}
