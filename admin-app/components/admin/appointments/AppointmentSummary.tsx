import { ServiceAppointmentStatusBadge } from '@/components/appointments/ServiceAppointmentStatusBadge';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import { formatAppointmentBikeName } from '@/lib/appointment-bike-name';
import { warrantyDecisions } from '@/lib/service-warranty';
import { formatStaffAppointmentDate } from '@/lib/staff-appointment-editing';
import { attendanceIndicator } from '@/lib/technician-task-order';
import { AdminTableRow, TableAction } from '../AdminTable';
import { useStaffWarrantyDetails } from './StaffWarrantyPanel';

function Assessment({ id, userId }: { id: string; userId: string }) {
  // The queue only supplies assessment presence. Observe details loaded by the drawer without fetching.
  const { data } = useStaffWarrantyDetails(id, userId, false);
  return <span className="block text-xs font-medium text-primary">
    {data ? warrantyDecisions[data.decision] : 'See warranty assessment'}
  </span>;
}

export function AppointmentSummary({ appointment, mobile, referenceTime, userId, onView }: {
  appointment: StaffServiceAppointment;
  mobile: boolean;
  referenceTime: number;
  userId: string;
  onView: (button: HTMLButtonElement) => void;
}) {
  const slot = appointment.scheduled_at ?? (appointment.status === 'requested' ? appointment.preferred_start_at : null);
  const attendance = attendanceIndicator(appointment, referenceTime);
  const number = <>
    <strong className="font-semibold">{appointment.appointment_number}</strong>
    {appointment.appointment_number.startsWith('HIST-') && <span className="block text-xs text-muted-foreground">Historical</span>}
  </>;
  const schedule = <>
    {!appointment.scheduled_at && slot && 'Requested time · '}
    {slot ? <time dateTime={slot} title="Philippine time">{formatStaffAppointmentDate(slot)}</time> : 'Not scheduled'}
  </>;
  const branch = <>
    {appointment.branch_name || 'Unassigned'}
    <span className="block text-xs text-muted-foreground">{appointment.service_mode === 'home_service' ? 'Home service' : 'Branch visit'}</span>
  </>;
  const bike = <>
    {formatAppointmentBikeName(appointment.bike_make, appointment.bike_model)}
    <span className="block text-xs text-muted-foreground capitalize">{appointment.service_type}</span>
  </>;
  const technician = appointment.assigned_technician_name?.trim() || 'Unassigned';
  const status = <ServiceAppointmentStatusBadge status={appointment.status} />;
  const assessment = appointment.warranty_assessment && <Assessment id={appointment.id} userId={userId} />;
  const warning = 'block text-xs text-amber-800 dark:text-amber-300';
  const cancellation = appointment.cancellation_request && <span className={warning}>Cancellation requested</span>;
  const notice = attendance && <span className={warning}>{attendance}</span>;
  const action = (
    <TableAction aria-haspopup="dialog" aria-label={`View details for ${appointment.appointment_number}`}
      onClick={event => onView(event.currentTarget)}>
      View details
    </TableAction>
  );

  if (!mobile) return (
    <AdminTableRow>
      <th scope="row" className="text-left font-normal">{number}
        <span className="block text-xs text-muted-foreground">{appointment.customer_name}</span>
      </th>
      <td>{schedule}{notice}</td>
      <td>{branch}</td>
      <td>{bike}{assessment}</td>
      <td>{technician}</td>
      <td>{status}{cancellation}</td>
      <td className="text-right">{action}</td>
    </AdminTableRow>
  );

  return (
    <li className="space-y-3 rounded-xl border bg-card p-3 text-sm wrap-anywhere @min-[40rem]:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">{number}<p className="text-xs text-muted-foreground">{schedule}</p></div>
        {status}
      </div>
      <dl className="grid gap-x-4 gap-y-2 @min-[17rem]:grid-cols-2 @min-[40rem]:grid-cols-3 [&_dt]:text-xs [&_dt]:text-muted-foreground">
        <div><dt>Customer</dt><dd>{appointment.customer_name}</dd></div>
        <div><dt>Branch / visit type</dt><dd>{branch}</dd></div>
        <div className="@min-[40rem]:row-span-2"><dt>Bike / service</dt><dd>{bike}</dd></div>
        <div><dt>Assigned technician</dt><dd>{technician}</dd></div>
      </dl>
      <div className="flex flex-wrap items-center gap-2 border-t pt-2">
        {(notice || cancellation || assessment) && <div>{notice}{cancellation}{assessment}</div>}
        <div className="ml-auto">{action}</div>
      </div>
    </li>
  );
}
