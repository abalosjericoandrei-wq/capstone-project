import { useState } from 'react';
import { toast } from 'sonner';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { updateAssignedServiceAppointmentStatusAction } from '@/data/actions/service-appointments';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { formatStaffAppointmentDate } from '@/lib/staff-appointment-editing';

export function MissedAppointmentNotice({ appointment, canManage, assigned }: {
  appointment: StaffServiceAppointment; canManage: boolean; assigned: boolean;
}) {
  const profile = useAdminProfile();
  const invalidate = useInvalidateServiceAppointmentsQuery();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const scheduled = appointment.scheduled_at;
  if (!scheduled || appointment.status !== 'confirmed') return null;
  const allowed = canManage || (assigned && hasPermission(profile, PERMISSIONS.serviceAppointmentsNoShow));

  async function confirm() {
    if (saving) return;
    setSaving(true);
    try {
      const result = await updateAssignedServiceAppointmentStatusAction({ appointmentId: appointment.id, status: 'no_show' });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success('Appointment marked as no-show.');
      await invalidate();
    } catch {
      setError('Could not confirm the change. Check the appointment before retrying.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
      <h3 className="font-semibold">Missed appointment</h3>
      <p>Scheduled for {formatStaffAppointmentDate(scheduled)}. Service has not started.</p>
      {assigned && <p>If the customer has arrived, use Start service below.</p>}
      {canManage && <p className="text-muted-foreground">{appointment.cancellation_request
        ? 'Review the pending cancellation request below.'
        : 'You can also reschedule or cancel this booking below.'}</p>}
      {allowed && !appointment.cancellation_request && <>
        <Button type="button" variant="outline" size="sm" onClick={() => { setError(''); setOpen(true); }}>
          Mark as no-show
        </Button>
        <ConfirmDialog open={open} onOpenChange={setOpen} title="Mark appointment as no-show?"
          description="Confirm that the customer did not arrive for this appointment and that service was never started."
          confirmLabel="Mark as no-show" loading={saving} error={error} onConfirm={confirm} />
      </>}
    </section>
  );
}
