import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { NewRoleContent } from '@/components/rbac/NewRoleContent';

export const metadata = { title: 'New Role' };

export default function NewRolePage() {
  return (
    <div className="space-y-6">
      <div>
        <Link prefetch={true}
          href="/admin/roles"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to roles
        </Link>
        <AdminPageHeader eyebrow="Administration" title="New role" subtitle="Create a reusable access level. The slug is permanent after creation." />
      </div>

      <NewRoleContent />
    </div>
  );
}
