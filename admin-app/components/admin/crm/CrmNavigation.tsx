'use client';

import { useAdminProfile } from '@/components/providers/AdminProvider';
import { CrmFollowUpCount } from './CrmFollowUpCount';
import { SmartLink } from "@/components/ui/SmartLink";
import { Button } from '@/components/ui/Button';

export function CrmNavigation({ current }: { current: 'customers' | 'follow-ups' }) {
  const profile = useAdminProfile();
  return (
    <nav aria-label="Customer CRM" className="flex flex-wrap gap-2">
      {[
        { id: 'customers', href: '/admin/crm', label: 'Customers' },
        { id: 'follow-ups', href: '/admin/crm/follow-ups', label: 'Follow-ups' },
      ].map(({ id, href, label }) => (
        <Button key={id} asChild variant={current === id ? 'default' : 'outline'} className="min-h-11 rounded-full">
          <SmartLink prefetch={true} href={href} aria-current={current === id ? 'page' : undefined} className="gap-2">
            {label}
            {id === 'follow-ups' && <CrmFollowUpCount profile={profile} tab={current === id ? 'active' : 'inactive'} />}
          </SmartLink>
        </Button>
      ))}
    </nav>
  );
}
