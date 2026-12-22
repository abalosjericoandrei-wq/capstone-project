'use client';

import { useTaskWarrantyChanges } from '@/data/appointments/task-warranty';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { RealtimeStatus } from '@/components/realtime/RealtimeStatus';
import { useRealtimeChanges } from '@/components/realtime/useRealtimeChanges';
import { StaffServiceAppointmentCard } from '@/components/admin/appointments/StaffServiceAppointmentCard';
import { StaffServiceAppointmentsSkeleton } from '@/components/admin/appointments/StaffServiceAppointmentsSkeleton';
import { TechnicianTaskCard } from '@/components/admin/appointments/TechnicianTaskCard';
import {
  ServiceAppointmentsQueryError,
  useInvalidateServiceAppointmentsQuery,
  useMyAssignedServiceAppointmentsQuery,
} from '@/data/appointments/client';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import { compareTechnicianTasks, technicianTaskStage } from '@/lib/technician-task-order';

type TaskFilter = 'all' | NonNullable<ReturnType<typeof technicianTaskStage>>;

const FILTERS: { id: TaskFilter; label: string }[] = [
  { id: 'to_do', label: 'To Do' },
  { id: 'ready_for_pickup', label: 'Ready for Pickup' },
  { id: 'completed', label: 'Completed' },
  { id: 'all', label: 'All' },
];

const REALTIME_TABLES = [
  'service_appointments',
  'service_appointment_internal_notes',
] as const;
const EMPTY_TASKS: StaffServiceAppointment[] = [];
const TASK_GRID_CLASS = 'grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3';

function matchesSearch(appointment: StaffServiceAppointment, search: string) {
  if (!search) return true;
  return [
    appointment.appointment_number,
    appointment.customer_name,
    appointment.contact_number,
    appointment.bike_make,
    appointment.bike_model,
    appointment.bike_serial_number ?? '',
    appointment.branch_name,
  ].some((value) => value.toLocaleLowerCase().includes(search));
}

export function TechnicianMyTasks({ userId, initialSearch = "", branchId = "" }: {
  userId: string;
  initialSearch?: string;
  branchId?: string;
}) {
  const [filter, setFilter] = useState<TaskFilter>(initialSearch ? 'all' : 'to_do');
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch.toLocaleLowerCase());
  const [openAppointmentId, setOpenAppointmentId] = useState<string | null>(null);
  const [openWarrantyDecision, setOpenWarrantyDecision] = useState(false);
  const [now, setNow] = useState(0);
  useTaskWarrantyChanges(userId);
  const appointmentsQuery = useMyAssignedServiceAppointmentsQuery(userId);
  const invalidateAppointments = useInvalidateServiceAppointmentsQuery();
  const invalidateOnRealtimeChange = useCallback(() => {
    void invalidateAppointments();
  }, [invalidateAppointments]);
  const realtimeState = useRealtimeChanges(
    `technician-my-tasks-${userId}`,
    REALTIME_TABLES,
    invalidateOnRealtimeChange,
  );

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSearch(searchInput.trim().toLocaleLowerCase()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, []);

  const tasks = useMemo(() => {
    const assignedTasks = appointmentsQuery.data ?? EMPTY_TASKS;
    return branchId ? assignedTasks.filter((task) => task.branch_id === branchId) : assignedTasks;
  }, [appointmentsQuery.data, branchId]);
  const selectedAppointment = tasks.find((task) => task.id === openAppointmentId) ?? null;
  const visibleTasks = useMemo(
    () => tasks
      .filter((task) => (filter === 'all' || technicianTaskStage(task.status) === filter) && matchesSearch(task, search))
      .sort(compareTechnicianTasks),
    [tasks, filter, search],
  );
  const filterCounts = useMemo(() => {
    const counts = { all: tasks.length, to_do: 0, ready_for_pickup: 0, completed: 0 };
    for (const task of tasks) {
      const stage = technicianTaskStage(task.status);
      if (stage) counts[stage]++;
    }
    return counts;
  }, [tasks]);
  const initialLoading = !appointmentsQuery.data && appointmentsQuery.isPending;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <AdminPageHeader eyebrow="Workshop" title="My tasks" subtitle="Service work assigned to you, including recent completions." />
        </div>
        {!initialLoading && <RealtimeStatus state={realtimeState} />}
      </header>

      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Task filters">
        <Input
          label="Search my tasks"
          type="search"
          placeholder="Appointment, customer, phone, or bike"
          value={searchInput}
          maxLength={100}
          onChange={(event) => setSearchInput(event.currentTarget.value)}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter tasks by status">
          {FILTERS.map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              className="min-h-11"
              variant={filter === id ? 'default' : 'outline'}
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id);
                setOpenAppointmentId(null);
              }}
            >
              {label} <span className="ml-1 tabular-nums">{filterCounts[id]}</span>
            </Button>
          ))}
        </div>
      </section>

      {initialLoading && <StaffServiceAppointmentsSkeleton className={TASK_GRID_CLASS} />}
      {!appointmentsQuery.data && appointmentsQuery.isError && (
        <div className="space-y-3">
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            {appointmentsQuery.error instanceof ServiceAppointmentsQueryError
              ? appointmentsQuery.error.message
              : 'Your assigned tasks could not be loaded.'}
          </p>
          <Button type="button" variant="outline" onClick={() => void appointmentsQuery.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {appointmentsQuery.data && (
        <>
          {appointmentsQuery.isError && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
              Tasks could not be refreshed. Showing the last loaded data.
            </p>
          )}
          {appointmentsQuery.isFetching && (
            <p className="text-sm text-muted-foreground" role="status">Updating your tasks…</p>
          )}
          {visibleTasks.length ? (
            <div className={TASK_GRID_CLASS}>
              {visibleTasks.map((appointment) => (
                <TechnicianTaskCard
                  key={appointment.id}
                  appointment={appointment}
                  userId={userId}
                  referenceTime={now}
                  onView={() => { setOpenWarrantyDecision(false); setOpenAppointmentId(appointment.id); }}
                  onInspectWarranty={() => { setOpenWarrantyDecision(true); setOpenAppointmentId(appointment.id); }}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-8 text-center">
              <h2 className="font-semibold">
                {search ? 'No matching tasks' : filter === 'to_do' ? 'No tasks to do' : 'No tasks in this view'}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {search
                  ? 'Try another appointment, customer, or bike search.'
                  : 'Assigned tasks and completions from the past 30 days will appear here.'}
              </p>
            </div>
          )}
          <Modal
            open={selectedAppointment !== null}
            title={selectedAppointment
              ? `${selectedAppointment.appointment_number} · ${selectedAppointment.customer_name}`
              : 'Task details'}
            onClose={() => setOpenAppointmentId(null)}
            size="wide"
          >
            {selectedAppointment && (
              <StaffServiceAppointmentCard
                appointment={selectedAppointment}
                referenceTime={now}
                userId={userId}
                canManage={false}
                canWork
                cardOpen
                onCardOpenChange={() => setOpenAppointmentId(null)}
                hideSummary
                openWarrantyDecision={openWarrantyDecision}
              />
            )}
          </Modal>
        </>
      )}
    </div>
  );
}
