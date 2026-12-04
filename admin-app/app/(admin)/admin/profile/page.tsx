import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { AccountSecurityCards } from '@/components/auth/AccountSecurityCards';
import { AccountTabs } from '@/components/auth/AccountTabs';
import { AdminProfileContent } from '@/components/auth/AdminProfileContent';
import { requireStaff } from '@/data/auth/guards';

export const metadata = { title: 'Profile' };

export default async function AdminProfilePage({ searchParams }: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { user } = await requireStaff('/admin/profile');
  const { tab } = await searchParams;
  const activeTab = tab === 'security' ? 'security' : 'profile';

  return (
    <div className="max-w-2xl space-y-6">
      <header>
        <AdminPageHeader eyebrow="Account" title="Profile" subtitle="Manage your staff profile and account security." />
      </header>
      <AccountTabs href="/admin/profile" activeTab={activeTab} />
      {activeTab === 'security' ? <AccountSecurityCards factors={user.factors} /> : <AdminProfileContent />}
    </div>
  );
}
