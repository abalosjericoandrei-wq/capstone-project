import { useState } from 'react';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Input } from '@/components/ui/Input';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { assessmentDecisions, assessmentRequirements, warrantyDecisions, type AssessmentDecision } from '@/lib/service-warranty';
import type { WarrantyDetails } from '@/types/service-warranty';

export function WarrantyAssessmentFields({ linked, replacementRevoked, existing }: {
  linked: boolean; replacementRevoked: boolean; existing?: WarrantyDetails | null;
}) {
  const profile = useAdminProfile();
  const choices = assessmentDecisions.filter(value => {
    if (value === 'recommend') return linked && hasPermission(profile, PERMISSIONS.warrantyRecommend);
    if (value === 'replacement_approved') return linked && !replacementRevoked;
    return linked || (value !== 'covered_repair' && value !== 'covered_maintenance');
  });
  const [decision, choose] = useState(() => choices.find(value => value === existing?.decision) ?? '');
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const additional = drafts.covered_maintenance?.additional ?? '';
  const draftKey = decision === 'covered_maintenance' && additional ? decision + ':' + additional : decision;
  const draft = drafts[draftKey] ?? {};
  function field(name: string) {
    return {
      name, value: draft[name] ?? (name === 'note' && existing?.decision === draftKey ? existing.decision_note ?? '' : ''),
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(name, event.target.value),
    };
  }
  function update(name: string, value: string) {
    const key = name === 'additional' ? decision : draftKey;
    setDrafts(current => ({ ...current, [key]: { ...current[key], [name]: value } }));
  }

  const selector = (
    <Select name="decision" label="Warranty decision" value={decision} onValueChange={choose} required>
      <option value="">Choose a decision</option>
      {choices.map(value => <option key={value} value={value}>
        {value === 'recommend' ? 'Recommend warranty revocation' : warrantyDecisions[value]}
      </option>)}
    </Select>
  );
  if (!decision) return selector;
  const rules = assessmentRequirements(decision as AssessmentDecision, decision === 'covered_maintenance' ? additional : undefined);
  const recommend = decision === 'recommend';
  const findings = decision === 'paid_repair' ? 'Why the service is not covered'
    : decision === 'further_review' ? 'Unresolved findings' : 'Inspection findings';
  const documentation = (
    <div className="space-y-3">
      <Textarea {...field('findings')} label={findings + ' (staff only)'} rows={2} required={!rules.routine}
        minLength={recommend ? 10 : undefined} maxLength={1500} />
      {recommend && <>
        <Textarea {...field('violation')} label="Policy violation and revocation reason" required minLength={5} maxLength={1500} />
        <Input {...field('policy')} label="Policy reference (optional)" maxLength={300} />
        <p className="text-sm text-muted-foreground">Coverage remains unchanged pending independent approval.</p>
      </>}
      {decision !== 'no_issues' && <Textarea {...field('evidence')} rows={2} required={rules.evidence}
        label={rules.evidence ? 'Evidence references (staff only)' : 'Supporting evidence if applicable (staff only)'} maxLength={1500} />}
      {rules.charge && <Input {...field('charge')} type="number" label="Proposed charge (PHP)" min="0.01" step="0.01" required />}
      <Textarea {...field('note')} label="Customer-facing explanation" rows={2} required={!rules.routine}
        helperText={rules.charge ? 'Explain the decision and include the proposed charges.' : 'The customer can see this explanation.'} maxLength={1500} />
    </div>
  );
  return <>
    {selector}
    {rules.selectCoverage && <Select name="coverage" label="Applicable warranty" value={draft.coverage ?? ''}
      onValueChange={value => update('coverage', value)} required>
      <option value="">Select coverage</option>
      <option value="replacement">Replacement & battery</option>
      <option value="maintenance">Maintenance</option>
      <option value="both">Both warranties</option>
    </Select>}
    {decision === 'replacement_approved' && <p className="text-sm">Requires eligible replacement & battery coverage.</p>}
    {decision === 'no_issues' && <p className="text-sm">No issues were found during inspection. Warranty coverage remains unchanged.</p>}
    {decision === 'covered_maintenance' && <>
      <p className="text-sm text-muted-foreground">Maintenance warranty eligibility is checked on save. Parts and extra services may cost more.</p>
      <Select name="additional" label="Maintenance details" value={additional} onValueChange={v => update('additional', v)}>
        <option value="">Routine maintenance only</option>
        <option value="issues">Additional findings</option>
        <option value="charges">Additional charges</option>
        <option value="exception">Policy exception</option>
        <option value="charged_exception">Policy exception with charges</option>
      </Select>
    </>}
    {rules.routine ? <details key={decision} className="space-y-2">
      <summary className="cursor-pointer text-sm font-medium">Add inspection notes (optional)</summary>
      {documentation}
    </details> : documentation}
  </>;
}
