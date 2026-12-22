import { AppointmentConcern } from '@/components/appointments/AppointmentConcern';
import type { ReactNode } from 'react';
import { formatAppointmentBikeName } from '@/lib/appointment-bike-name';
import { formatPhp } from '@/lib/commerce';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import { formatStaffAppointmentDate, isClosedStaffAppointment } from '@/lib/staff-appointment-editing';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">{children}</dd>
    </div>
  );
}

export function StaffAppointmentDetails({ appointment, showVisitDetails = false }: {
  appointment: StaffServiceAppointment;
  showVisitDetails?: boolean;
}) {
  const address = [appointment.address_line1, appointment.barangay, appointment.city, appointment.province, appointment.postal_code]
    .filter(Boolean).join(', ');
  const unassignedNote = appointment.status === 'requested'
    ? 'Assignment is pending while the booking is reviewed.'
    : isClosedStaffAppointment(appointment.status) || appointment.status === 'ready_for_pickup'
      ? 'No technician was recorded for this service.'
      : 'A technician has yet to be assigned to this booking.';

  return (
    <div className="@container min-w-0 space-y-4 wrap-anywhere">
      <div className="grid gap-4 @lg:grid-cols-2">
        <section className="min-w-0 space-y-2">
          <h3 className="font-semibold">Customer &amp; bike</h3>
          <dl className="grid gap-2">
            <Fact label="Contact number">{appointment.contact_number}</Fact>
            <Fact label="Bike model">{formatAppointmentBikeName(appointment.bike_make, appointment.bike_model)}</Fact>
            <Fact label="Serial number">{appointment.bike_serial_number || 'Not provided'}</Fact>
            {showVisitDetails && (
              <>
                <Fact label="Service branch">{appointment.branch_name || 'Unassigned'}</Fact>
                <Fact label="Visit type">{appointment.service_mode === 'home_service' ? 'Home service' : 'Branch visit'}</Fact>
              </>
            )}
            {address && <Fact label="Home address">{address}</Fact>}
          </dl>
        </section>
        <section className="min-w-0 space-y-2">
          <h3 className="font-semibold">Appointment schedule</h3>
          <dl className="grid gap-2">
            <Fact label="Requested schedule">
              <time dateTime={appointment.preferred_start_at}>{formatStaffAppointmentDate(appointment.preferred_start_at)}</time>
            </Fact>
            <Fact label="Confirmed schedule">
              {appointment.scheduled_at ? (
                <time dateTime={appointment.scheduled_at}>{formatStaffAppointmentDate(appointment.scheduled_at)}</time>
              ) : 'Not yet confirmed'}
            </Fact>
          </dl>
          <p className="text-xs text-muted-foreground">All times in Philippine time (PHT).</p>
        </section>
      </div>
      <section className="grid items-center gap-1 rounded-xl border bg-card p-3 @lg:grid-cols-[auto_1fr] @lg:gap-4">
        <h3 className="font-semibold">Technician assignment</h3>
        {appointment.assigned_technician_id ? (
          <p className="text-sm font-medium">{appointment.assigned_technician_name?.trim() || 'Technician assigned · Name unavailable'}</p>
        ) : (
          <div>
            <p className="text-sm font-medium">No technician assigned</p>
            <p className="text-xs text-muted-foreground">{unassignedNote}</p>
          </div>
        )}
      </section>
      {(appointment.work_summary || ['ready_for_pickup', 'completed'].includes(appointment.status)) && (
        <section className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4">
          <h3 className="font-semibold">Technician Service Report</h3>
          <p className="whitespace-pre-wrap break-words text-sm">{appointment.work_summary ?? 'No work report was recorded.'}</p>
          <dl className="grid gap-3 @lg:grid-cols-2">
            <Fact label="Parts replaced">{appointment.parts_replaced ?? 'None recorded'}</Fact>
            <Fact label="Work completed">{appointment.work_completed_at ? formatStaffAppointmentDate(appointment.work_completed_at) : 'Not recorded'}</Fact>
          </dl>
        </section>
      )}
      {appointment.payment_outcome && (
        <section className="space-y-3 border-t pt-3">
          <h3 className="font-semibold">Payment &amp; release</h3>
          <dl className="grid gap-3 @lg:grid-cols-3">
            <Fact label="Outcome"><span className="capitalize">{appointment.payment_outcome.replaceAll('_', ' ')}</span></Fact>
            <Fact label="Amount paid">{formatPhp(appointment.paid_amount_minor ?? 0)}</Fact>
            {appointment.payment_method && <Fact label="Method">{appointment.payment_method.replaceAll('_', ' ')}</Fact>}
            {appointment.payment_reference && <Fact label="Reference">{appointment.payment_reference}</Fact>}
            {appointment.released_at && <Fact label="Released">{formatStaffAppointmentDate(appointment.released_at)}</Fact>}
          </dl>
        </section>
      )}
      <section className="space-y-3 border-t pt-3">
        <h3 className="font-semibold">Service &amp; costs</h3>
        <dl className="grid gap-3 @lg:grid-cols-3">
          <Fact label="Service type"><span className="capitalize">{appointment.service_type}</span></Fact>
          <Fact label="Estimate">{appointment.estimate_minor === null ? 'Not recorded' : formatPhp(appointment.estimate_minor)}</Fact>
          <Fact label="Final total">{appointment.final_total_minor === null ? 'Not recorded' : formatPhp(appointment.final_total_minor)}</Fact>
        </dl>
        <AppointmentConcern value={appointment.issue_description} />
      </section>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {appointment.created_at && (
          <div>
            <dt className="inline">Requested on </dt>
            <dd className="inline"><time dateTime={appointment.created_at}>{formatStaffAppointmentDate(appointment.created_at)}</time></dd>
          </div>
        )}
        <div>
          <dt className="inline">Last updated </dt>
          <dd className="inline"><time dateTime={appointment.updated_at}>{formatStaffAppointmentDate(appointment.updated_at)}</time></dd>
        </div>
      </dl>
    </div>
  );
}
