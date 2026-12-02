'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { DeliveryZonesContent } from '@/components/admin/commerce/DeliveryZonesContent';

export function AdminDeliveryZonesView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.deliveryZonesRead))) return null;
  return (
    <div className="space-y-6">
      <header>
        <AdminPageHeader eyebrow="Locations & Delivery" title="Delivery zones" subtitle="Set delivery areas and PHP delivery fees used during checkout." />
      </header>
      <DeliveryZonesContent />
    </div>
  );
}
