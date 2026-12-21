'use client';

import type { ServiceAppointmentFilters } from '@/lib/validations/service-appointments';

const pills = [
  { status: '', label: 'All' },
  { status: 'requested', label: 'Pending' },
  { status: 'confirmed', label: 'Confirmed' },
  { status: 'in_service', label: 'In Progress' },
  { status: 'ready_for_pickup', label: 'Ready for Pickup' },
  { status: 'completed', label: 'Completed' },
  { status: 'cancelled_group', label: 'Cancelled' },
] as const;

export function StaffAppointmentQueueFilters({ status, counts, onChange }: {
  status: ServiceAppointmentFilters['status'];
  counts: Record<string, number> | undefined;
  onChange: (status: ServiceAppointmentFilters['status']) => void;
}) {
  return (
    <div role="group" aria-label="Appointment status" className="flex flex-wrap gap-1.5">
      {pills.map(({ status: value, label }) => {
        const selected = status === value;
        const count = value ? counts?.[value] : counts && Object.values(counts).reduce((sum, total) => sum + total, 0);
        return (
          <button key={value} type="button" aria-pressed={selected} onClick={() => onChange(value)}
            className="h-9 shrink-0 whitespace-nowrap rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground">
            {label}{' '}
            {count !== undefined && <span className="ml-1 tabular-nums">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
