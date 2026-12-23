'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { InventoryValuationReport } from '@/components/admin/commerce/InventoryValuationReport';

export function AdminInventoryView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.productsManage))) return null;

  return (
    <div data-inventory-workspace className="min-w-0 space-y-4">
      <header>
        <AdminPageHeader eyebrow="Sales & Inventory" title="Inventory valuation" subtitle="Review on-hand quantities, known receipt costs, and stock whose historical cost is not available." />
      </header>
      <InventoryValuationReport profile={profile} />
    </div>
  );
}
