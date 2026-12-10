'use client';

import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { StaffServiceAppointments } from '@/components/admin/appointments/StaffServiceAppointments';

export function AdminAppointmentsView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.serviceAppointmentsRead) && profile.role !== 'technician')) return null;

  return (
    <StaffServiceAppointments
      userId={profile.id}
      canManage={hasPermission(profile, PERMISSIONS.serviceAppointmentsManage)}
      canWork={hasPermission(profile, PERMISSIONS.serviceAppointmentsWork)}
    />
  );
}
