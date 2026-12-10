'use client';

import { useSearchParams } from 'next/navigation';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { serviceAppointmentFiltersSchema } from '@/lib/validations/service-appointments';
import { TechnicianMyTasks } from '@/components/admin/appointments/TechnicianMyTasks';

export function AdminMyTasksView() {
  const params = useSearchParams();
  const search = params.get("q")?.trim().slice(0, 100) ?? "";
  const branchId = serviceAppointmentFiltersSchema.shape.branchId.parse(params.get("branch") ?? "");
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.serviceAppointmentsRead) && profile.role === 'technician' && hasPermission(profile, PERMISSIONS.serviceAppointmentsWork))) return null;

  return <TechnicianMyTasks key={JSON.stringify([search, branchId])} userId={profile.id} initialSearch={search} branchId={branchId} />;
}
