'use client';

import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { StaffServiceAppointmentCard } from './StaffServiceAppointmentCard';
import { WeeklyServiceScheduleGrid } from './WeeklyServiceScheduleGrid';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { parseDateValue, toDateValue } from '@/components/ui/date-picker-dates';
import { useServiceAvailabilityRealtime } from '@/components/realtime/useServiceAvailabilityRealtime';
import { getWeeklyServiceScheduleAction } from '@/data/actions/weekly-service-schedule';
import { serviceAppointmentsQueryKey } from '@/data/appointments/query-keys';
import { getManilaToday } from '@/lib/reports/order-sales-dates';
import { mondayOfScheduleWeek, shiftScheduleDate } from '@/lib/weekly-service-schedule';

const dateRange = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const weeklyQueryKey = [...serviceAppointmentsQueryKey, 'weekly-schedule'] as const;

export function WeeklyServiceSchedule({ userId, branches, initialBranchId, canManage, canWork }: {
  userId: string;
  branches: { id: string; name: string }[];
  initialBranchId: string;
  canManage: boolean;
  canWork: boolean;
}) {
  const today = getManilaToday();
  const [week, setWeek] = useState(() => mondayOfScheduleWeek(parseDateValue(today)!));
  const [selectedBranch, setSelectedBranch] = useState(initialBranchId);
  const branchId = branches.find(({ id }) => id === selectedBranch)?.id ?? branches[0]?.id ?? '';
  const [openId, setOpenId] = useState<string | null>(null);
  const weekStart = toDateValue(week);
  const queryClient = useQueryClient();
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: [...weeklyQueryKey, userId, branchId] });
  }, [branchId, queryClient, userId]);
  const realtime = useServiceAvailabilityRealtime(branchId, refresh);
  const schedule = useQuery({
    queryKey: [...weeklyQueryKey, userId, branchId, weekStart],
    queryFn: async () => {
      const result = await getWeeklyServiceScheduleAction({ branchId, weekStart });
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    enabled: Boolean(branchId),
    refetchInterval: realtime === 'connected' ? false : 60000,
    staleTime: 15000,
    retry: false,
  });
  const selected = schedule.data?.appointments.find(({ id }) => id === openId);

  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="weekly-schedule-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <div>
            <h2 id="weekly-schedule-heading" className="text-lg font-semibold">Weekly Schedule Timetable</h2>
            <p className="text-sm text-muted-foreground">Philippine time</p>
          </div>
          <Select label="Service branch" value={branchId} onValueChange={(value) => { setOpenId(null); setSelectedBranch(value); }}>
            {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold" aria-live="polite">{dateRange.formatRange(week, shiftScheduleDate(week, 6))}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setWeek((date) => shiftScheduleDate(date, -7))}>
              <ChevronLeft aria-hidden="true" /> Previous Week
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setWeek(mondayOfScheduleWeek(parseDateValue(getManilaToday())!))}>Today</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setWeek((date) => shiftScheduleDate(date, 7))}>
              Next Week <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
      {schedule.isPending && <p role="status" className="text-sm text-muted-foreground">Loading weekly schedule...</p>}
      {schedule.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <p>{schedule.error.message}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void schedule.refetch()}>Retry</Button>
        </div>
      )}
      {schedule.data && <WeeklyServiceScheduleGrid {...schedule.data} week={week} today={today} onOpen={setOpenId} />}
      {selected && (
        <Modal open title={selected.appointment_number + ' \u00B7 ' + selected.customer_name} size="wide" onClose={() => setOpenId(null)}>
          <StaffServiceAppointmentCard key={selected.id} appointment={selected} referenceTime={schedule.dataUpdatedAt} userId={userId} canManage={canManage}
            canWork={canWork} cardOpen onCardOpenChange={() => setOpenId(null)} hideSummary />
        </Modal>
      )}
    </section>
  );
}
