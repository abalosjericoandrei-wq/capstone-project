'use client';

import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import {
  OrdersContent,
} from '@/components/admin/commerce/OrdersContent';

export function AdminOrdersView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.ordersRead))) return null;
  return <OrdersContent />;
}
