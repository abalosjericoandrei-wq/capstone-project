import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { CrmNavigation } from './CrmNavigation';

export function CrmHeader({ current, title, description }: {
  current: 'customers' | 'follow-ups';
  title: string;
  description: string;
}) {
  return (
    <header className="flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <AdminPageHeader eyebrow="Customers & Support" title={title} subtitle={description} />
      </div>
      <CrmNavigation current={current} />
    </header>
  );
}
