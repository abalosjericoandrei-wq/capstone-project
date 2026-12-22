'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { warrantyQueryPolicy } from '@/data/appointments/task-warranty';
import { appointmentWarrantyGateKey } from '@/data/appointments/query-keys';
import { Button } from '@/components/ui/Button';
import { WarrantyUnitPanel } from './WarrantyUnitPanel';
import { WarrantyManagement } from './WarrantyManagement';
import { WarrantyAssessmentFields } from './WarrantyAssessmentFields';
import { useCoverage } from '@/data/appointments/warranty-coverage';
import { StaffWarrantyExchange } from './StaffWarrantyExchange';
import { Input } from '@/components/ui/Input';
import { WarrantySummary } from '@/components/appointments/WarrantySummary';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import { getStaffWarrantyDetailsAction, previewStaffWarrantyAction, saveStaffWarrantyAction, startStaffWarrantyReviewAction } from '@/data/actions/service-warranty';
import { canRecordWarrantyDecision } from '@/lib/service-warranty';
import type { ServiceAppointmentStatus } from '@/types/commerce-tables';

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
    ...warrantyQueryPolicy,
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
    ...warrantyQueryPolicy,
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
  const bike = preview.data;
  const unit = coverage.data?.[0];
  const timingNote = bike?.timing === 'within_window'
    ? 'Reported within the replacement window. Timing alone does not establish eligibility.'
    : bike?.timing === 'after_window' ? 'Reported after the replacement window. Maintenance is assessed separately.' : undefined;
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
      if (!details && !hasReview && !(mode === 'link' && data.receipt)) {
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
        queryClient.setQueriesData({ queryKey: gateKey }, false);
      } else {
        void queryClient.invalidateQueries({ queryKey: gateKey });
      }
      setMode(null);
      markSaved();
      setFeedback('Warranty assessment updated.');
      void queryClient.invalidateQueries({ queryKey: ['warranty-coverage', userId, 'appointment', appointmentId] });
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
      <section aria-label="Warranty information" className="space-y-2 border-t pt-3 text-sm">
        <h3 className="text-base font-semibold">Warranty information</h3>
        {preview.isError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert">Could not check the linked E-bike purchase.</p>
            <Button type="button" variant="outline" onClick={() => void preview.refetch({ cancelRefetch: false })}>Retry</Button>
          </div>
        ) : preview.isPending ? <p role="status">Checking purchase history...</p> : (
          bike?.serial || unit ? (
            <WarrantyUnitPanel model={bike?.model ?? unit?.model ?? null} variant={unit?.variant}
              serial={bike?.serial ?? unit?.serial ?? null} order={bike?.order_number ?? unit?.order}
              start={unit?.start ?? bike?.handover_on} wheels={unit?.wheels ?? details?.wheel_count}
              verification={verifiedSerial ? 'Verified E-bike' : 'Needs review'}>
              {unit ? (
                <WarrantyManagement key={unit.id} unit={unit} timingNote={timingNote}
                  allowManagement={status !== 'requested' && status !== 'confirmed'} />
              ) : coverage.isPending ? <p role="status">Checking coverage…</p>
                : !coverage.isError && <p>Warranty information is incomplete. Verify the original handover.</p>}
            </WarrantyUnitPanel>
          ) : (
            <p className="font-medium">{bike?.timing === 'multiple_matches'
              ? 'Needs review · Multiple E-bike purchases' : 'No linked E-bike purchase found'}</p>
          )
        )}
      </section>
      {coverage.isError && <p role="alert">Unable to load coverage. <button type="button" className="underline" onClick={() => void coverage.refetch({ cancelRefetch: false })}>Retry</button></p>}
      {details && <WarrantySummary details={details} compact purchaseShown={Boolean(preview.data?.serial && preview.data.serial === details.original_serial && preview.data.order_number === details.order_number && preview.data.handover_on === details.handover_on && preview.data.deadline === details.deadline && preview.data.timing === details.timing)} />}
      {(editable || canLink) && !preview.isPending && (
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Button type="button" variant={verifiedSerial ? 'default' : 'outline'} disabled={saving} onClick={() => open('review')}>
              {decided ? 'Edit decision' : 'Record decision'}
            </Button>
          )}
          {canLink && <Button type="button" variant={verifiedSerial ? 'outline' : 'default'} disabled={saving} onClick={() => open('link')}>
            {verifiedSerial ? 'Link different serial' : 'Verify purchased bike'}
          </Button>}
        </div>
      )}
      {query.isError && <div className="flex items-center gap-2">
        <p role="alert">Warranty assessment could not be loaded.</p>
        <Button type="button" variant="outline" onClick={() => void query.refetch({ cancelRefetch: false })}>Retry assessment</Button>
      </div>}
      {canManage && details?.decision === 'replacement_approved' && (
        <StaffWarrantyExchange appointmentId={appointmentId} userId={userId} originalSerial={details.original_serial} existingHandover={Boolean(details.replacement_handover_on)} revoked={Boolean(replacementRevoked)}
          onChanged={() => { void query.refetch(); void coverage.refetch(); }} />
      )}
      {((mode === 'review' && editable) || (mode === 'link' && canLink)) && (
        <form ref={decisionForm} data-admin-edit key={mode} onSubmit={submit} className="space-y-3 rounded-xl border p-4">
          {mode === 'review' ? (
            <WarrantyAssessmentFields linked={Boolean(details?.unit_id || verifiedSerial)}
              replacementRevoked={Boolean(replacementRevoked)} existing={details} />
          ) : (
            <>
              <Input name="serial" label="Original serial number" required maxLength={100} />
              <details className="space-y-2 text-sm">
                <summary className="cursor-pointer">Historical purchase without an online account</summary>
                <Input name="receipt" label="Original sales receipt number" maxLength={80} />
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="verified" className="mt-1" />
                  I verified the customer’s ownership against the original receipt and physical unit.
                </label>
              </details>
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
