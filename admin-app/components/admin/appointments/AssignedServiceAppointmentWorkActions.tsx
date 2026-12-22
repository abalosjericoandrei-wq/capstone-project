'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { warrantyQueryPolicy } from '@/data/appointments/task-warranty';
import { appointmentWarrantyGateKey } from '@/data/appointments/query-keys';
import { createClient } from '@/data/supabase/client';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import { updateAssignedServiceAppointmentStatusAction } from '@/data/actions/service-appointments';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import type { Database } from '@/types/database';

type AssignedWorkStatus = Database['public']['Functions']['set_assigned_service_appointment_status']['Args']['p_status'];

export function AssignedServiceAppointmentWorkActions({
  appointment,
  userId,
  canWork,
  primaryOnly = false,
  onInspectWarranty,
}: {
  appointment: StaffServiceAppointment;
  userId: string;
  canWork: boolean;
  primaryOnly?: boolean;
  onInspectWarranty?: () => void;
}) {
  const [savingStatus, setSavingStatus] = useState<AssignedWorkStatus | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [error, setError] = useState('');
  const invalidate = useInvalidateServiceAppointmentsQuery();
  const isAssignedWorker = canWork && appointment.assigned_technician_id === userId;
  const checkingCompletion = isAssignedWorker && appointment.status === 'in_service';
  const warranty = useQuery({
    queryKey: [...appointmentWarrantyGateKey(userId, appointment.id), appointment.bike_serial_number],
    enabled: checkingCompletion,
    queryFn: async () => {
      const { data, error } = await createClient().rpc('service_appointment_requires_warranty_decision', { p_appointment_id: appointment.id });
      if (error) throw error;
      return data;
    },
    ...warrantyQueryPolicy,
  });
  const completionBlocked = checkingCompletion && (warranty.data !== false || warranty.isError);
  const inspect = checkingCompletion && warranty.data === true && !warranty.isError && onInspectWarranty;
  const primaryAction: { label: string; status: AssignedWorkStatus } | null =
    appointment.status === 'confirmed'
      ? { label: 'Start service', status: 'in_service' }
      : appointment.status === 'in_service'
        ? appointment.service_mode === 'branch_visit'
          ? { label: 'Mark ready for pickup', status: 'ready_for_pickup' }
          : { label: 'Finish repair', status: 'ready_for_pickup' }
        : null;

  if (!isAssignedWorker || (!primaryAction && appointment.status !== 'ready_for_pickup')) return null;

  async function updateStatus(status: AssignedWorkStatus, report?: { workSummary: string; partsReplaced: string }) {
    setError('');
    setSavingStatus(status);
    try {
      const result = await updateAssignedServiceAppointmentStatusAction({
        appointmentId: appointment.id,
        status,
        ...report,
      });
      if (!result.success) {
        if (result.error === 'Record a warranty decision before finishing this service appointment.') {
          setReportOpen(false);
          void warranty.refetch({ cancelRefetch: false });
        }
        setError(result.error);
        return;
      }
      setReportOpen(false);
      await invalidate();
      toast.success(
        status === 'no_show'
          ? 'Appointment marked as no-show.'
          : `Appointment moved to ${status.replaceAll('_', ' ')}.`
      );
    } catch (statusError) {
      console.error('Could not update service appointment status.', statusError);
      setError('Appointment status could not be updated. Please try again.');
    } finally {
      setSavingStatus(null);
    }
  }

  function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!primaryAction || savingStatus || completionBlocked) return;
    const form = new FormData(event.currentTarget);
    const workSummary = String(form.get('workSummary') ?? '').trim();
    if (workSummary.length < 3) {
      setError('Enter at least 3 characters describing the work performed.');
      return;
    }
    void updateStatus(primaryAction.status, {
      workSummary,
      partsReplaced: String(form.get('partsReplaced') ?? ''),
    });
  }

  return (
    <div className="space-y-2">
      {primaryAction && !reportOpen && (
        <Button
          type="button"
          className="min-h-11 w-full"
          loading={savingStatus === primaryAction.status}
          disabled={savingStatus !== null || (completionBlocked && !inspect)}
          onClick={() => {
            if (inspect) { inspect(); return; }
            if (appointment.status === 'in_service') setReportOpen(true);
            else void updateStatus(primaryAction.status);
          }}
        >
          {inspect ? 'Inspect & record decision' : primaryAction.label}
        </Button>
      )}
      {checkingCompletion && warranty.data === true && !inspect && (
        <p className="text-sm text-muted-foreground" role="status">
          {appointment.service_mode === 'branch_visit'
            ? 'Record a warranty decision above before marking this unit ready for pickup.'
            : 'Record a warranty decision above before finishing this repair.'}
        </p>
      )}
      {checkingCompletion && warranty.isError && (
        <div className="text-sm">
          <p role="alert">Unable to verify the warranty decision. Check again before finishing this repair.</p>
          <Button type="button" variant="link" disabled={warranty.isFetching}
            onClick={() => void warranty.refetch({ cancelRefetch: false })}>Retry warranty check</Button>
        </div>
      )}
      {reportOpen && primaryAction && (
        <form onSubmit={submitReport} className="space-y-3 rounded-lg border bg-card p-4">
          <Textarea name="workSummary" label="Work Done / Service Summary" required minLength={3} maxLength={2000}
            placeholder="Describe repairs, adjustments, or diagnostics performed..." />
          <Textarea name="partsReplaced" label="Parts Replaced" maxLength={1000}
            placeholder="List any replaced parts or serials, or leave blank." />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={completionBlocked} loading={savingStatus !== null}>{primaryAction.label}</Button>
            <Button type="button" variant="outline" disabled={savingStatus !== null} onClick={() => { setReportOpen(false); setError(''); }}>Back</Button>
          </div>
        </form>
      )}
      {!primaryOnly && appointment.status === 'confirmed' && (
        <Button
          type="button"
          size="sm"
          variant="link"
          loading={savingStatus === 'no_show'}
          disabled={savingStatus !== null}
          onClick={() => { void updateStatus('no_show'); }}
        >
          Mark as no-show
        </Button>
      )}
      {appointment.status === 'ready_for_pickup' && (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground" role="status">
          Repair finished — waiting for Sales/Cashier release.
        </p>
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}
