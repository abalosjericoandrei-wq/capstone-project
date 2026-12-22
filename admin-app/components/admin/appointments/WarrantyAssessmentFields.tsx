import { useState } from 'react';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Input } from '@/components/ui/Input';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { WarrantyDecision } from '@/types/service-warranty';

export function WarrantyAssessmentFields({ decision, linked }: { decision: WarrantyDecision; linked: boolean }) {
  const profile = useAdminProfile();
  const [recommend, setRecommend] = useState(false);
  const eligible = linked && hasPermission(profile, PERMISSIONS.warrantyRecommend)
    && (decision === 'paid_repair' || decision === 'further_review');
  return (
    <>
      <Select key={decision} name="coverage" label="Applicable warranty" required>
        <option value="">Select coverage</option>
        <option value="replacement">Replacement & battery</option>
        {decision !== 'replacement_approved' && <option value="maintenance">Maintenance</option>}
        {decision !== 'replacement_approved' && <option value="both">Both warranties</option>}
      </Select>
      {eligible && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="recommend" checked={recommend} onChange={event => setRecommend(event.target.checked)} />
          Recommend revocation of selected coverage
        </label>
      )}
      <Textarea name="findings" label="Inspection findings (staff only)" required={eligible && recommend}
        minLength={eligible && recommend ? 10 : undefined} maxLength={1500} />
      {eligible && recommend && (
        <>
          <p className="text-sm text-muted-foreground">A denied claim does not revoke coverage. Document the violation for independent approval.</p>
          <Textarea name="violation" label="Policy violation and reason" required minLength={5} maxLength={1500} />
          <Input name="policy" label="Policy reference, if available" maxLength={300} />
        </>
      )}
      <Textarea name="evidence" label="Supporting notes and evidence references (staff only)" maxLength={1500} />
    </>
  );
}
