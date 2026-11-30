'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CancellationReasonDialog } from '@/components/admin/CancellationReasonDialog';
import { cancelStaffServiceAppointmentAction } from '@/data/actions/service-appointment-cancellations';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';

export function StaffCancelAppointment({ appointmentId, reference }: { appointmentId: string; reference: string }) {
  const [open, setOpen] = useState(false);
  const invalidate = useInvalidateServiceAppointmentsQuery();

  async function cancel(reason: string) {
    const result = await cancelStaffServiceAppointmentAction({ appointmentId, reason });
    if (!result.success) return result.error;
    toast.success('Appointment cancelled.');
    void invalidate();
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 w-full text-destructive sm:w-auto" onClick={() => setOpen(true)}>
        Cancel appointment
      </Button>
      {open && (
        <CancellationReasonDialog title={'Cancel ' + reference + '?'}
          description="Contact the customer if you need to arrange another time."
          onClose={() => setOpen(false)} onConfirm={cancel} />
      )}
    </>
  );
}
