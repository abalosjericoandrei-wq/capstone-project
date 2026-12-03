'use client';

import type { UserProfile } from '@/types/database';
import { useCrmFollowUpCount } from '@/data/crm/client';

export function CrmFollowUpCount({ profile, compact, tab }: {
  profile: UserProfile;
  compact?: boolean;
  tab?: 'active' | 'inactive';
}) {
  const { data: count } = useCrmFollowUpCount(profile, !tab);
  const position = tab ? '' : compact ? 'absolute right-0 top-0' : 'ml-auto';
  const colors = tab === 'inactive'
    ? 'bg-secondary text-secondary-foreground'
    : tab === 'active'
      ? 'bg-primary text-primary-foreground ring-1 ring-inset ring-primary-foreground/50'
      : 'bg-primary text-primary-foreground';
  if (!count) return null;
  const label = `${count} open CRM follow-up${count === 1 ? '' : 's'}`;
  return (
    <span aria-label={label} title={label} aria-live="polite"
      className={`inline-flex min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${position} ${colors}`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}
