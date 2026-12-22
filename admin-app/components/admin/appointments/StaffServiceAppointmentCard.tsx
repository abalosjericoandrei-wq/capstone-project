'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { formatAppointmentBikeName } from '@/lib/appointment-bike-name';
import { CancellationReason } from "@/components/commerce/CancellationReason";

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AdminTableRow, TableAction } from "../AdminTable";
import { Modal } from '@/components/ui/Modal';
import { toast } from 'sonner';
import { ServiceAppointmentStatusBadge } from '@/components/appointments/ServiceAppointmentStatusBadge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { StaffAppointmentManageForm } from '@/components/admin/appointments/StaffAppointmentManageForm';
import { AssignedServiceAppointmentWorkActions } from '@/components/admin/appointments/AssignedServiceAppointmentWorkActions';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import {
  updateServiceAppointmentNoteAction,
} from '@/data/actions/service-appointments';
import { reviewServiceAppointmentCancellationAction } from '@/data/actions/service-appointment-cancellations';
import { StaffAppointmentDetails } from '@/components/admin/appointments/StaffAppointmentDetails';
import { StaffWarrantyPanel } from '@/components/admin/appointments/StaffWarrantyPanel';
import { formatStaffAppointmentDate, isClosedStaffAppointment } from '@/lib/staff-appointment-editing';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import { attendanceIndicator } from '@/lib/technician-task-order';
import { MissedAppointmentNotice } from './MissedAppointmentNotice';
import { StaffAppointmentReleaseForm } from './StaffAppointmentReleaseForm';

export function StaffServiceAppointmentCard({
  appointment,
  userId,
  canManage,
  canWork,
  cardOpen,
  onCardOpenChange,
  referenceTime = 0,
  hideSummary = false,
  openWarrantyDecision = false,
  hideWorkActions = false,
}: {
  appointment: StaffServiceAppointment;
  userId: string;
  canManage: boolean;
  canWork: boolean;
  cardOpen: boolean;
  onCardOpenChange: (open: boolean) => void;
  referenceTime?: number;
  hideSummary?: boolean;
  openWarrantyDecision?: boolean;
  hideWorkActions?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!cardOpen || hideSummary) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, [cardOpen, hideSummary]);

  const [error, setError] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [savingCancellation, setSavingCancellation] = useState<'approve' | 'reject' | null>(null);
  const [editingNote, setEditingNote] = useState(false);
  const invalidate = useInvalidateServiceAppointmentsQuery();

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    setError('');
    const note = new FormData(event.currentTarget).get('note');
    if (typeof note !== 'string') return;
    setSavingNote(true);
    try {
      const result = await updateServiceAppointmentNoteAction({
        appointmentId: appointment.id,
        note,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setEditingNote(false);
      markSaved();
      await invalidate();
      toast.success('Appointment note saved.');
    } catch (saveError) {
      console.error('Could not save appointment note.', saveError);
      setError('The note could not be saved. Please try again.');
    } finally {
      setSavingNote(false);
    }
  }

  async function reviewCancellation(decision: 'approve' | 'reject') {
    setError('');
    setSavingCancellation(decision);
    try {
      const request = appointment.cancellation_request;
      if (!request) return;
      const result = await reviewServiceAppointmentCancellationAction({
        requestId: request.id,
        decision,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      await invalidate();
      toast.success(
        decision === 'approve'
          ? 'Appointment cancellation approved.'
          : 'Cancellation request rejected.'
      );
    } catch (reviewError) {
      console.error('Could not review appointment cancellation request.', reviewError);
      setError('The cancellation request could not be reviewed. Please try again.');
    } finally {
      setSavingCancellation(null);
    }
  }

  const closed = isClosedStaffAppointment(appointment.status);
  const summarySlot = appointment.scheduled_at ?? (appointment.status === 'requested' ? appointment.preferred_start_at : null);
  const attendance = attendanceIndicator(appointment, referenceTime);
  const cardContent = (
    <div className="space-y-4">
        {appointment.status === "cancelled" && <CancellationReason reason={appointment.cancellation_reason} />}
        {attendance && appointment.status === 'confirmed' && appointment.scheduled_at && (
          <MissedAppointmentNotice key={appointment.scheduled_at} appointment={appointment}
            canManage={canManage} assigned={canWork && appointment.assigned_technician_id === userId} />
        )}
        {attendance && appointment.status === 'requested' && <p className="text-sm text-muted-foreground">{attendance}</p>}
        <StaffAppointmentDetails appointment={appointment} showVisitDetails={hideSummary} />
        {(canManage || (canWork && appointment.assigned_technician_id === userId)) && (
          <StaffWarrantyPanel appointmentId={appointment.id} userId={userId} status={appointment.status}
            existing={Boolean(appointment.warranty_assessment)} canManage={canManage}
            canWork={canWork && appointment.assigned_technician_id === userId}
            openDecision={openWarrantyDecision} />
        )}
        {canManage && appointment.cancellation_request && (
        <section className="mt-4 space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
          <div>
            <h3 className="font-medium">Cancellation request for review</h3>
            <p className="mt-1 text-sm font-medium">{appointment.cancellation_request.subject}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
              {appointment.cancellation_request.reason}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="destructive"
              loading={savingCancellation === 'approve'}
              disabled={savingCancellation !== null}
              onClick={() => { void reviewCancellation('approve'); }}
            >
              Approve cancellation
            </Button>
            <Button
              type="button"
              variant="outline"
              loading={savingCancellation === 'reject'}
              disabled={savingCancellation !== null}
              onClick={() => { void reviewCancellation('reject'); }}
            >
              Reject request
            </Button>
          </div>
        </section>
        )}

        {canManage && !closed && appointment.status !== "ready_for_pickup" && (
          <StaffAppointmentManageForm
            key={[appointment.status, appointment.scheduled_at, appointment.assigned_technician_id,
              appointment.estimate_minor, appointment.final_total_minor].join(':')}
            appointment={appointment}
            userId={userId}
          />
        )}

        {canManage && appointment.status === "ready_for_pickup" && <StaffAppointmentReleaseForm appointment={appointment} userId={userId} />}
        {!hideWorkActions && (
          <AssignedServiceAppointmentWorkActions
            appointment={appointment}
            userId={userId}
            canWork={canWork}
          />
        )}

        <section className="space-y-3 border-t pt-4">
          <h3 className="font-semibold">Internal notes</h3>
          {editingNote ? (
            <form data-admin-edit onSubmit={saveNote} className="space-y-2">
              <Textarea name="note" key={appointment.id + '-' + appointment.internal_note}
                label="Internal staff note" helperText="Visible to authorized staff only."
                defaultValue={appointment.internal_note} maxLength={4000} rows={3} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="min-h-11" loading={savingNote}>Save note</Button>
                <Button type="button" variant="outline" className="min-h-11" disabled={savingNote}
                  data-admin-cancel onClick={() => setEditingNote(false)}>Discard changes</Button>
              </div>
            </form>
          ) : (
            <>
              <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{appointment.internal_note || 'No internal notes yet.'}</p>
              {(canManage || canWork) && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => { setError(''); setEditingNote(true); }}>
                  {appointment.internal_note ? 'Edit internal note' : 'Add internal note'}
                </Button>
              )}
            </>
          )}
        </section>
        {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
      </div>
  );
  if (hideSummary) return cardContent;

  return (
    <>
      <AdminTableRow>
          <th scope="row" className="text-left font-normal">
            <strong className="font-semibold">{appointment.appointment_number}</strong>
            {appointment.appointment_number.startsWith('HIST-') && <span className="block text-xs text-muted-foreground">Historical</span>}
            <span className="block text-xs text-muted-foreground">{appointment.customer_name}</span>
          </th>
          <td>
            {!appointment.scheduled_at && summarySlot && <span className="block text-xs text-muted-foreground">Requested time</span>}
            {summarySlot ? <time dateTime={summarySlot} title="Philippine time">{formatStaffAppointmentDate(summarySlot)}</time> : 'No scheduled time'}
            {attendance && <span className="block text-xs text-amber-800 dark:text-amber-300">{attendance}</span>}
          </td>
          <td>
            {appointment.branch_name || 'Unassigned'}
            <span className="block text-xs text-muted-foreground">{appointment.service_mode === 'home_service' ? 'Home service' : 'Branch visit'}</span>
          </td>
          <td>
            {formatAppointmentBikeName(appointment.bike_make, appointment.bike_model)}
            <span className="block text-xs text-muted-foreground capitalize">{appointment.service_type}</span>
            {appointment.warranty_assessment && <span className="block text-xs font-medium text-primary">Warranty assessment</span>}
          </td>
          <td>
            <span className="block text-xs text-muted-foreground lg:hidden">Technician</span>
            {appointment.assigned_technician_name?.trim() || 'Unassigned'}
          </td>
          <td>
            <ServiceAppointmentStatusBadge status={appointment.status} />
            {appointment.cancellation_request && <span className="block text-xs text-amber-800 dark:text-amber-300">Cancellation requested</span>}
          </td>
          <td className="col-span-full text-right">
            <TableAction ref={trigger} aria-haspopup="dialog"
              aria-label={`View details for ${appointment.appointment_number}`} onClick={() => onCardOpenChange(true)}>
              View details
            </TableAction>
          </td>
      </AdminTableRow>
      {cardOpen && createPortal(
        <Modal open placement="right" title={appointment.appointment_number}
          onClose={() => {
            onCardOpenChange(false);
            requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
          }}>
          <div className="space-y-4 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-sm">
              <div>
                <p className="font-medium">{appointment.customer_name}</p>
                <p className="text-muted-foreground">
                  {appointment.branch_name || 'Unassigned'} &middot; {appointment.service_mode === 'home_service' ? 'Home service' : 'Branch visit'}
                </p>
              </div>
              <ServiceAppointmentStatusBadge status={appointment.status} />
            </div>
            {cardContent}
          </div>
        </Modal>,
        document.body
      )}
    </>
  );
}
