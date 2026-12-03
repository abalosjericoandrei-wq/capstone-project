'use client';

import { useId, useState } from 'react';
import { CalendarPlus, NotebookPen } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CrmWriteForms } from './CrmWriteForms';
import type { CrmLatestBranch, CrmStaffOption } from '@/types/crm';

type Panel = 'note' | 'follow-up';

export function CrmProfileActions({ customerId, staff, canAddNote, canCreateFollowUp, latestBranch }: {
  customerId: string; staff: CrmStaffOption[]; canAddNote: boolean; canCreateFollowUp: boolean;
  latestBranch: CrmLatestBranch | null;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const panelId = useId();
  const followUpStaff = latestBranch?.branch_id ? staff.filter((person) => person.branch_id === latestBranch.branch_id) : staff;
  const canOpenFollowUp = canCreateFollowUp && Boolean(latestBranch && followUpStaff.length);
  const visiblePanel = (panel === 'note' && canAddNote) || (panel === 'follow-up' && canOpenFollowUp) ? panel : null;

  function toggle(next: Panel) {
    setPanel((current) => current === next ? null : next);
  }



  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {canAddNote && staff.length > 0 && <Button type="button" variant={panel === 'note' ? 'default' : 'outline'} className="min-h-11 gap-2"
          aria-expanded={panel === 'note'} aria-controls={panelId} onClick={() => toggle('note')}>
          <NotebookPen className="size-4" aria-hidden="true" /> Add note
        </Button>}
        {canOpenFollowUp && <Button type="button" variant={panel === 'follow-up' ? 'secondary' : 'default'} className="min-h-11 gap-2"
          aria-expanded={panel === 'follow-up'} aria-controls={panelId} onClick={() => toggle('follow-up')}>
          <CalendarPlus className="size-4" aria-hidden="true" /> Create follow-up
        </Button>}
      </div>
      {canCreateFollowUp && !canOpenFollowUp && (
        <p className="text-sm text-muted-foreground">{!latestBranch ? 'Could not verify the customer’s latest branch.'
          : 'No eligible staff are available for this customer’s follow-up branch.'}</p>
      )}
      {canAddNote && !staff.length && <p className="text-sm text-muted-foreground">No eligible branches are available for internal notes.</p>}
      <div id={panelId} hidden={!visiblePanel}>
        {visiblePanel && <CrmWriteForms key={visiblePanel === 'note' ? 'note' : latestBranch?.branch_id ?? 'any-branch'}
          mode={visiblePanel} customerId={customerId} staff={visiblePanel === 'note' ? staff : followUpStaff}
          lockedBranchName={visiblePanel === 'follow-up' ? latestBranch?.branch_name : undefined} />}
      </div>
    </div>
  );
}
