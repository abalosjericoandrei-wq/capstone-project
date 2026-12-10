import { ServiceAppointmentStatusBadge } from '@/components/appointments/ServiceAppointmentStatusBadge';
import { formatAppointmentBikeName } from '@/lib/appointment-bike-name';
import { toDateValue } from '@/components/ui/date-picker-dates';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import {
  isScheduleSlotClosed, manilaScheduleSlot, scheduleClockMinutes, shiftScheduleDate, SCHEDULE_SLOT_MINUTES,
} from '@/lib/weekly-service-schedule';

const separator = ' \u00B7 ';

const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

type Hours = { day_of_week: number; is_open: boolean; opens_at: string | null; closes_at: string | null };
type Closure = { starts_at: string; ends_at: string };

export function WeeklyServiceScheduleGrid({ week, today, hours, closures, appointments, onOpen }: {
  week: Date;
  today: string;
  hours: Hours[];
  closures: Closure[];
  appointments: StaffServiceAppointment[];
  onOpen: (appointmentId: string) => void;
}) {
  const days = Array.from({ length: 7 }, (_, index) => shiftScheduleDate(week, index));
  const hoursByDay = new Map(hours.map((entry) => [entry.day_of_week, entry]));
  const appointmentsBySlot = new Map<string, StaffServiceAppointment[]>();
  let start = 8 * 60;
  let end = 18 * 60;
  for (const entry of hours) {
    if (!entry.is_open || !entry.opens_at || !entry.closes_at) continue;
    start = Math.min(start, Math.floor(scheduleClockMinutes(entry.opens_at) / SCHEDULE_SLOT_MINUTES) * SCHEDULE_SLOT_MINUTES);
    end = Math.max(end, Math.ceil(scheduleClockMinutes(entry.closes_at) / SCHEDULE_SLOT_MINUTES) * SCHEDULE_SLOT_MINUTES);
  }
  for (const appointment of appointments) {
    if (!appointment.scheduled_at) continue;
    const { day, minute } = manilaScheduleSlot(appointment.scheduled_at);
    const key = day + ':' + minute;
    const matches = appointmentsBySlot.get(key) ?? [];
    matches.push(appointment);
    appointmentsBySlot.set(key, matches);
    start = Math.min(start, minute);
    end = Math.max(end, minute + SCHEDULE_SLOT_MINUTES);
  }
  const slots = Array.from({ length: (end - start) / SCHEDULE_SLOT_MINUTES }, (_, index) => start + index * SCHEDULE_SLOT_MINUTES);

  return (
    <>
      <div tabIndex={0} role="region" aria-label="Weekly appointment timetable, scroll horizontally for more days"
        className="overflow-x-auto overscroll-x-contain rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <table className="w-full min-w-[58rem] table-fixed border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-20 border-b border-r bg-muted p-2 text-left text-xs uppercase tracking-wide text-muted-foreground">Time</th>
              {days.map((day) => {
                const date = toDateValue(day);
                const isToday = date === today;
                return (
                  <th key={date} scope="col" aria-current={isToday ? 'date' : undefined}
                    className={`border-b border-r p-2 text-left last:border-r-0 ${isToday ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                    <time dateTime={date} className="block text-sm font-semibold">{monthDay.format(day)}</time>
                    <span className={`block text-xs font-normal ${isToday ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>{weekday.format(day)}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {slots.map((minute) => (
              <tr key={minute} className="h-11">
                <th scope="row" className="sticky left-0 z-10 border-b border-r bg-card px-2 py-2 text-left align-top text-xs font-medium tabular-nums text-muted-foreground">
                  {clock.format(new Date(minute * 60000))}
                </th>
                {days.map((day) => {
                  const date = toDateValue(day);
                  const closed = isScheduleSlotClosed(date, minute, hoursByDay.get(day.getUTCDay()), closures);
                  const matches = appointmentsBySlot.get(date + ':' + minute) ?? [];
                  return (
                    <td key={date} className={`border-b border-r p-0.5 align-top last:border-r-0 ${closed ? 'bg-muted/65' : date === today ? 'bg-primary/5' : 'bg-background'}`}>
                      {closed && <span className="sr-only">Closed or outside operating hours</span>}
                      {matches.map((appointment) => {
                        const assignedName = appointment.assigned_technician_name?.trim();
                        const technician = !appointment.assigned_technician_id ? 'Unassigned'
                          : assignedName && !/^technician$/i.test(assignedName) ? assignedName : 'Name unavailable';
                        const service = appointment.service_type + separator + formatAppointmentBikeName(appointment.bike_make, appointment.bike_model);
                        const people = appointment.customer_name + separator + technician;

                        return (
                          <button key={appointment.id} type="button" onClick={() => onOpen(appointment.id)}
                            className="mb-0.5 block w-full cursor-pointer rounded-md border border-primary/25 border-l-2 border-l-primary bg-card px-1.5 py-0.5 text-left text-xs leading-[14px] transition-colors last:mb-0 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <span className="flex min-w-0 items-center gap-1">
                              <span className="shrink-0 font-semibold">{appointment.appointment_number}</span>
                              <ServiceAppointmentStatusBadge status={appointment.status} compact />
                            </span>
                            <span title={service} className="block truncate capitalize">{service}</span>
                            <span title={people} className="block truncate text-muted-foreground">{people}</span>
                          </button>
                        );
                      })}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden="true" className="size-3 rounded-sm border bg-muted" /> Closed or outside operating hours
      </p>
    </>
  );
}
