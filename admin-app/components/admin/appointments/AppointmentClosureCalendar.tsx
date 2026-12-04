'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Clock, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { monthStart, parseDateValue, shiftMonth, toDateValue } from '@/components/ui/date-picker-dates';
import { deleteServiceAppointmentClosureAction } from '@/data/actions/service-appointment-closures';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import { useServiceAppointmentClosuresQuery } from '@/data/appointments/closures-client';
import { getManilaToday } from '@/lib/reports/order-sales-dates';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { AddAppointmentClosureModal } from './AddAppointmentClosureModal';
import { BranchServiceHoursModal } from './BranchServiceHoursModal';

type Closure = NonNullable<ReturnType<typeof useServiceAppointmentClosuresQuery>['data']>[number];
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dateTime = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
});
const time = new Intl.DateTimeFormat('en-PH', { timeStyle: 'short', timeZone: 'Asia/Manila' });
const dayLabel = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'UTC' });

export function AppointmentClosureCalendar({ userId, branches }: {
  userId: string;
  branches: { id: string; name: string }[];
}) {
  const { is_full_access: canEditWeeklyHours } = useAdminProfile();
  const [weeklyHoursOpen, setWeeklyHoursOpen] = useState(false);
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const branch = branches.find(({ id }) => id === branchId) ?? branches[0];
  const [month, setMonth] = useState(() => monthStart(parseDateValue(getManilaToday())!));
  const [addDate, setAddDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<Closure | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closuresQuery = useServiceAppointmentClosuresQuery(userId, branch?.id ?? '', toDateValue(month));
  const invalidateAppointments = useInvalidateServiceAppointmentsQuery();
  const today = getManilaToday();
  const todayDate = parseDateValue(today)!;
  const nextMonth = shiftMonth(month, 1);
  const days = Array.from({ length: (nextMonth.getTime() - month.getTime()) / 86_400_000 }, (_, index) =>
    new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), index + 1)),
  );

  async function removeClosure() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await deleteServiceAppointmentClosureAction(selected.id);
      if (!result.success) {
        setError(result.error);
        return;
      }
      await invalidateAppointments();
      toast.success('Branch closure removed.');
      setSelected(null);
    } catch {
      setError('Branch closure could not be removed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!branch) return (
    <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
      No service branches are available to manage closure times.
    </p>
  );

  return (
    <section className="space-y-4 rounded-xl border bg-card p-3 sm:p-6">
      <h2 className="font-semibold">Manage branch closure times</h2>
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <Select label="Service branch" value={branch.id} onValueChange={setBranchId} containerClassName="w-full sm:w-56">
          {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </Select>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
          <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <h3 className="min-w-0 whitespace-nowrap text-center text-sm font-semibold sm:min-w-28" aria-live="polite">
            {month.toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' })}
          </h3>
          <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Next month" onClick={() => setMonth(nextMonth)}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-10 shrink-0" onClick={() => setMonth(monthStart(todayDate))}>Today</Button>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {canEditWeeklyHours && (
            <Button type="button" variant="outline" onClick={() => setWeeklyHoursOpen(true)}>
              <Clock className="mr-1 size-4" aria-hidden="true" /> Weekly hours
            </Button>
          )}
          <Button type="button" onClick={() => setAddDate(today)}>
            <Plus className="mr-1 size-4" aria-hidden="true" /> Add closure
          </Button>
        </div>
      </div>
      {closuresQuery.isPending && <p role="status" className="text-sm text-muted-foreground">Loading branch closures…</p>}
      {closuresQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <p>{closuresQuery.error.message}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void closuresQuery.refetch()}>Retry</Button>
        </div>
      )}
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border" aria-label="Branch closure calendar">
        {weekdays.map((day) => <div key={day} className="bg-muted py-2 text-center text-xs sm:px-2 font-medium">{day}</div>)}
        {Array.from({ length: month.getUTCDay() }, (_, index) => <div key={'blank-' + index} className="border-t border-r bg-muted/30" />)}
        {days.map((day) => {
          const date = toDateValue(day);
          const starts = Date.parse(date + 'T00:00:00+08:00');
          const ends = starts + 86_400_000;
          const closures = (closuresQuery.data ?? []).filter((closure) =>
            Date.parse(closure.starts_at) < ends && Date.parse(closure.ends_at) > starts,
          );
          return (
            <div key={date} className="relative min-h-20 min-w-0 space-y-1 border-t border-r p-1 sm:min-h-28 sm:p-2">
              {date >= today && (
                <Button type="button" variant={null} size={null} className="absolute inset-0 hover:bg-muted/40 focus-visible:ring-inset"
                  aria-label={'Add closure on ' + dayLabel.format(day)} onClick={() => setAddDate(date)} />
              )}
              <span aria-current={date === today ? 'date' : undefined}
                className={`pointer-events-none relative inline-flex size-6 items-center justify-center rounded-full text-xs ${date === today ? 'bg-primary text-primary-foreground' : ''}`}>
                {day.getUTCDate()}
              </span>
              {closures.map((closure) => {
                const startTime = new Date(closure.starts_at);
                const endTime = new Date(closure.ends_at);
                const timeRange = startTime.getTime() < starts
                  ? endTime.getTime() >= ends ? 'All day' : 'Until ' + time.format(endTime)
                  : endTime.getTime() >= ends ? 'From ' + time.format(startTime)
                    : time.format(startTime) + ' – ' + time.format(endTime);
                const label = [timeRange, closure.reason].filter(Boolean).join(' · ');
                return (
                  <Button key={closure.id} type="button" variant={null} size={null} title={label}
                    aria-label={`View closure on ${dayLabel.format(day)}, ${label}`}
                    className="relative block w-full truncate rounded-md border border-primary/20 bg-primary/10 px-1 py-1 text-left text-[10px] text-primary hover:bg-primary/20 sm:px-2 sm:text-xs"
                    onClick={() => { setError(''); setSelected(closure); }}>
                    {label}
                  </Button>
                );
              })}
            </div>
          );
        })}
      </div>
      {weeklyHoursOpen && (
        <BranchServiceHoursModal key={branch.id} branch={branch} userId={userId}
          onClose={() => setWeeklyHoursOpen(false)} />
      )}
      {addDate && <AddAppointmentClosureModal branch={branch} branches={branches} date={addDate} today={today}
        onClose={() => setAddDate(null)} onChanged={(date) => {
          const start = parseDateValue(date);
          if (start) setMonth(monthStart(start));
          return invalidateAppointments();
        }} />}
      {selected && (
        <Modal open title="Branch closure" onClose={() => { if (!busy) setSelected(null); }}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Close</Button>
              <Button type="button" variant="destructive" loading={busy} onClick={() => void removeClosure()}>Remove closure</Button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <p className="font-medium">{branch.name}</p>
            <p>From {dateTime.format(new Date(selected.starts_at))} to {dateTime.format(new Date(selected.ends_at))} (Philippine time)</p>
            <p className="whitespace-pre-wrap break-words text-muted-foreground">{selected.reason || 'No reason provided.'}</p>
            {error && <p className="text-destructive" role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </section>
  );
}
