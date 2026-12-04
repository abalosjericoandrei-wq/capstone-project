import { redirect } from 'next/navigation';
import { AccountSecurityCards } from '@/components/auth/AccountSecurityCards';
import { AccountTabs } from '@/components/auth/AccountTabs';
import { CustomerProfileQuery } from '@/components/auth/CustomerProfileQuery';
import { requireCustomer } from '@/data/auth/guards';
import { isStaff } from '@/lib/permissions';

export const metadata = { title: 'My Account' };

export default async function ProfilePage({ searchParams }: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { profile, user } = await requireCustomer('/profile');
  if (isStaff(profile)) redirect('/admin/profile');
  const { tab } = await searchParams;
  const activeTab = tab === 'security' ? 'security' : 'profile';

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your personal information and account security.</p>
      </header>
      <AccountTabs href="/profile" activeTab={activeTab} />
      {activeTab === 'security' ? <AccountSecurityCards factors={user.factors} /> : <CustomerProfileQuery />}
    </div>
  );
}
