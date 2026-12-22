'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appointmentWarrantyGateKey } from '@/data/appointments/query-keys';
import { Button } from '@/components/ui/Button';
import { WarrantyManagement } from './WarrantyManagement';
import { WarrantyAssessmentFields } from './WarrantyAssessmentFields';
import { useCoverage } from '@/data/appointments/warranty-coverage';
import { StaffWarrantyExchange } from './StaffWarrantyExchange';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { WarrantySummary } from '@/components/appointments/WarrantySummary';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import { getStaffWarrantyDetailsAction, previewStaffWarrantyAction, saveStaffWarrantyAction, startStaffWarrantyReviewAction } from '@/data/actions/service-warranty';
import { canRecordWarrantyDecision, formatWarrantyDate, warrantyDecisionRequiresNote, warrantyDecisions } from '@/lib/service-warranty';
import type { WarrantyDecision } from '@/types/service-warranty';
import type { ServiceAppointmentStatus } from '@/types/commerce-tables';

const decisions = ['covered_repair', 'replacement_approved', 'paid_repair', 'further_review'] as const;
type Mode = 'link' | 'review';

export function useStaffWarrantyDetails(appointmentId: string, userId: string, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['staff-warranty-details', userId, appointmentId],
    queryFn: async () => {
      const result = await getStaffWarrantyDetailsAction(appointmentId);
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    retry: false,
  });
}

export function StaffWarrantyPanel({ appointmentId, userId, status, existing, canManage, canWork, openDecision = false }: {
  appointmentId: string;
  userId: string;
  status: ServiceAppointmentStatus;
  existing: boolean;
  canManage: boolean;
  canWork: boolean;
  openDecision?: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(openDecision ? 'review' : null);
  const decisionForm = useRef<HTMLFormElement>(null);
  const queryClient = useQueryClient();
  const gateKey = appointmentWarrantyGateKey(userId, appointmentId);
  const [decision, setDecision] = useState<WarrantyDecision>('covered_repair');
  const [feedback, setFeedback] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [started, setStarted] = useState(false);
  const hasReview = existing || started;
  const invalidate = useInvalidateServiceAppointmentsQuery();
  const query = useStaffWarrantyDetails(appointmentId, userId, true);
  const preview = useQuery({
    queryKey: ['staff-warranty-preview', userId, appointmentId],
    queryFn: async () => {
      const result = await previewStaffWarrantyAction(appointmentId);
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    retry: false,
  });
  const details = query.data;
  const coverage = useCoverage('appointment', appointmentId, userId, Boolean(details?.unit_id || preview.data?.serial));
  const replacementRevoked = coverage.data?.some(unit =>
    unit.coverages.some(row => row.type === 'replacement' && row.status === 'Revoked'));
  const editable = (canManage || canWork) && canRecordWarrantyDecision(status) &&
    !details?.replacement_serial && query.isSuccess;
  const canLink = canManage && (status === 'requested' || status === 'confirmed' || canRecordWarrantyDecision(status)) &&
    !details?.replacement_serial && query.isSuccess;
  const verifiedSerial = preview.data?.timing === 'within_window' || preview.data?.timing === 'after_window'
    ? preview.data.serial : null;
  const decided = Boolean(details && details.decision !== 'under_review');

  useEffect(() => {
    if (mode !== 'review' || !editable) return;
    const frame = requestAnimationFrame(() => {
      decisionForm.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [mode, editable]);

  function open(next: Mode) {
    setFeedback('');
    if (next === 'review') setDecision(details?.decision && details.decision !== 'under_review' ? details.decision : 'covered_repair');
    setMode(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    if (!mode || saving || (mode === 'review' ? !editable : !canLink)) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setFeedback('');
    try {
      if (!details && !hasReview) {
        const startedReview = await startStaffWarrantyReviewAction(appointmentId);
        if (!startedReview.success) {
          setFailed(true);
          setFeedback(startedReview.error);
          return;
        }
        setStarted(true);
        void invalidate();
      }
      const result = await saveStaffWarrantyAction({
        ...data, kind: mode, appointmentId, unitId: details?.unit_id ?? undefined,
        ...(mode === 'review' && !details?.unit_id && verifiedSerial ? { matchedSerial: verifiedSerial } : {}),
      });
      setFailed(!result.success);
      if (!result.success) {
        setFeedback(result.error);
        await Promise.all([query.refetch(), preview.refetch()]);
        return;
      }
      if (mode === 'review') {
        await queryClient.cancelQueries({ queryKey: gateKey });
        queryClient.setQueryData(gateKey, false);
      } else {
        void queryClient.invalidateQueries({ queryKey: gateKey });
      }
      setMode(null);
      markSaved();
      setFeedback('Warranty assessment updated.');
      void queryClient.invalidateQueries({ queryKey: ['warranty-coverage'] });
      await Promise.all([query.refetch(), preview.refetch()]);
    } catch {
      setFailed(true);
      setFeedback('Could not save the assessment. Check the current record before retrying.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <section aria-label="Warranty status" className="space-y-2 border-t pt-3 text-sm">
        <h3 className="text-base font-semibold">Warranty Status</h3>
        {preview.isError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert">Could not check the linked E-bike purchase.</p>
            <Button type="button" variant="outline" onClick={() => void preview.refetch()}>Retry</Button>
          </div>
        ) : preview.isPending ? <p role="status">Checking purchase history...</p> : (
          <>
            <p className="font-medium">{!preview.data || (!preview.data.serial && preview.data.timing !== 'multiple_matches') ? 'No Linked E-Bike Purchase Found'
              : preview.data.timing === 'within_window' ? 'Verified E-bike · Reported within replacement window'
              : preview.data.timing === 'after_window' ? 'Verified E-bike · Reported after replacement window'
              : preview.data.timing === 'multiple_matches' ? 'Needs Review (Multiple E-Bike Purchases)'
              : 'Needs Review (Missing or Inconsistent Handover Date)'}</p>
            {preview.data?.serial && <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-muted-foreground">Model / serial</dt><dd>{preview.data.model} / {preview.data.serial}</dd></div>
              <div><dt className="text-muted-foreground">Original order</dt><dd>{preview.data.order_number}</dd></div>
              <div><dt className="text-muted-foreground">Handover date</dt><dd>{preview.data.handover_on ? formatWarrantyDate(preview.data.handover_on) : 'Not recorded'}</dd></div>
              <div><dt className="text-muted-foreground">Replacement deadline</dt><dd>{preview.data.deadline ? formatWarrantyDate(preview.data.deadline) : 'Needs review'}</dd></div>
            </dl>}
          </>
        )}
      </section>
      {coverage.isError && <p role="alert">Unable to load coverage. <button type="button" className="underline" onClick={() => void coverage.refetch()}>Retry</button></p>}
      {coverage.data?.map(unit => <WarrantyManagement key={unit.id} unit={unit} />)}
      {details && <WarrantySummary details={details} compact purchaseShown={Boolean(preview.data?.serial && preview.data.serial === details.original_serial && preview.data.order_number === details.order_number && preview.data.handover_on === details.handover_on && preview.data.deadline === details.deadline && preview.data.timing === details.timing)} />}
      {(editable || canLink) && !preview.isPending && (
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Button type="button" variant={verifiedSerial ? 'default' : 'outline'} disabled={saving} onClick={() => open('review')}>
              {decided ? 'Edit decision' : 'Record decision'}
            </Button>
          )}
          {canLink && <Button type="button" variant={verifiedSerial ? 'link' : 'default'} disabled={saving} onClick={() => open('link')}>
            {verifiedSerial ? 'Link different serial' : 'Verify purchased bike'}
          </Button>}
        </div>
      )}
      {query.isError && <div className="flex items-center gap-2">
        <p role="alert">Warranty assessment could not be loaded.</p>
        <Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry assessment</Button>
      </div>}
      {canManage && details?.decision === 'replacement_approved' && (
        <StaffWarrantyExchange appointmentId={appointmentId} userId={userId} originalSerial={details.original_serial} existingHandover={Boolean(details.replacement_handover_on)} revoked={Boolean(replacementRevoked)}
          onChanged={() => { void query.refetch(); void coverage.refetch(); }} />
      )}
      {((mode === 'review' && editable) || (mode === 'link' && canLink)) && (
        <form ref={decisionForm} data-admin-edit key={mode} onSubmit={submit} className="space-y-3 rounded-xl border p-4">
          {mode === 'review' ? (
            <>
              <Select name="decision" label="Warranty decision" className="min-h-11" value={decision} onValueChange={(value) => setDecision(value as WarrantyDecision)} required>
                {decisions.filter((decision) => decision !== 'replacement_approved' || (!replacementRevoked && (details?.unit_id || verifiedSerial)))
                  .map((decision) => <option key={decision} value={decision}>{warrantyDecisions[decision]}</option>)}
              </Select>
              {!details?.unit_id && !verifiedSerial && <p className="text-sm text-muted-foreground">Verify the purchased bike before approving a replacement.</p>}
              <WarrantyAssessmentFields decision={decision} linked={Boolean(details?.unit_id || verifiedSerial)} />
              <Textarea name="note" label="Decision and charges" helperText="Explain the finding and any charges. The customer can see this note." required={warrantyDecisionRequiresNote(decision)} maxLength={1500} defaultValue={details?.decision_note ?? ""} />
            </>
          ) : (
            <>
              <Input name="serial" label="Original serial number" required maxLength={100} />
              {details?.unit_id && decided && <p className="text-sm text-muted-foreground">
                Linking a different bike clears the current decision so staff can review the new purchase.
              </p>}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" loading={saving}>Save</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => setMode(null)}>Discard</Button>
          </div>
        </form>
      )}
      {feedback && <p role={failed ? 'alert' : 'status'} className={failed ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{feedback}</p>}
    </div>
  );
}
