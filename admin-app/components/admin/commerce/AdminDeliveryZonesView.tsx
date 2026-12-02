'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { DeliveryPricingManager } from '@/components/admin/commerce/DeliveryPricingManager';

export function AdminDeliveryZonesView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.deliveryZonesRead))) return null;
  return (
    <div className="space-y-6">
      <header>
        <AdminPageHeader eyebrow="Locations & Delivery" title="Delivery zones" subtitle="Manage delivery rates and Cavite border crossings used to calculate checkout fees." />
      </header>
      <DeliveryPricingManager />
    </div>
  );
}
