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
    <div role="group" aria-label="Appointment status" className="flex gap-2 overflow-x-auto pb-1">
      {pills.map(({ status: value, label }) => {
        const selected = status === value;
        const count = value ? counts?.[value] : counts && Object.values(counts).reduce((sum, total) => sum + total, 0);
        return (
          <button key={value} type="button" aria-pressed={selected} onClick={() => onChange(value)}
            className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium ${selected ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent'}`}>
            {label}
            {count !== undefined && <span className="rounded-full bg-background/25 px-1.5 tabular-nums">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
