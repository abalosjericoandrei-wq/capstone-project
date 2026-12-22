import { HelpCenter } from '@/components/help/HelpCenter';
import { requireStaff } from '@/data/auth/guards';
import { getAdminHelpTopics } from '@/data/help/admin-help-topics';

export const metadata = { title: 'Staff Guide' };

export default async function StaffGuidePage() {
  const { profile } = await requireStaff('/admin/help');
  return (
    <HelpCenter
      adminEyebrow="Resources"
      title="Staff Guide"
      description="Find step-by-step instructions for the tasks available to you."
      searchPlaceholder="Search guides and instructions"
      topicGroups={getAdminHelpTopics(profile)}
      quickLinks={[]}
      showPolicies={false}
    />
  );
}
