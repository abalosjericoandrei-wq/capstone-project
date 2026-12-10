import { BranchScheduleSettings } from '@/components/admin/settings/BranchScheduleSettings';
import { requirePermission } from '@/data/auth/guards';
import { PERMISSIONS } from '@/lib/permissions';

export const metadata = { title: 'Branch hours & closures' };

export default async function Page() {
  const { profile } = await requirePermission(PERMISSIONS.serviceAppointmentsManage, '/admin/settings/branch-schedule');
  return <BranchScheduleSettings userId={profile.id} />;
}
