'use client';

import { StatusNavigation } from '../StatusNavigation';
import type { ServiceAppointmentFilters } from '@/lib/validations/service-appointments';

const pills = [
  { id: 'all', label: 'All' },
  { id: 'requested', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'missed', label: 'Missed' },
  { id: 'in_service', label: 'In Progress' },
  { id: 'ready_for_pickup', label: 'Ready for Pickup' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'no_show', label: 'No-show' },
] as const;

export function StaffAppointmentQueueFilters({ status, counts, onChange }: {
  status: ServiceAppointmentFilters['status'];
  counts: Record<string, number> | undefined;
  onChange: (status: ServiceAppointmentFilters['status']) => void;
}) {
  return (
    <StatusNavigation<(typeof pills)[number]['id']>
      label="Appointment status" tabs={pills} counts={counts} selected={status || 'all'}
      onChange={id => onChange(id === 'all' ? '' : id)}
    />
  );
}
