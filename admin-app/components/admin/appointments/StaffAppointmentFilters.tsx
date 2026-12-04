'use client';

import { useId, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { SERVICE_APPOINTMENT_STATUSES, type ServiceAppointmentFilters } from '@/lib/validations/service-appointments';

export function StaffAppointmentFilters({
  filters, branches, search, onSearchChange, onChange, onClear,
}: {
  filters: ServiceAppointmentFilters;
  branches: { id: string; name: string }[];
  search: string;
  onSearchChange: (value: string) => void;
  onChange: (field: 'status' | 'branchId' | 'date', value: string) => void;
  onClear: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const showStatus = filters.view !== 'upcoming';
  const activeFilterCount = [showStatus && filters.status, filters.branchId, filters.date].filter(Boolean).length;

  return (
    <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
      <div className="flex items-center gap-3">
        <Input
          type="search"
          aria-label="Search appointments"
          containerClassName="flex-1"
          placeholder="Appointment, customer, phone, or bike"
          value={search}
          maxLength={100}
          leadingIcon={<Search className="size-4" />}
          onChange={(event) => onSearchChange(event.currentTarget.value)}
        />
        <Button type="button" variant="outline" className="h-11 shrink-0 gap-2 px-3"
          aria-expanded={isOpen} aria-controls={panelId} onClick={() => setIsOpen((open) => !open)}>
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filters
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-primary/10 px-1.5 text-xs text-primary" aria-label={`${activeFilterCount} active filters`}>
              {activeFilterCount}
            </span>
          )}
        </Button>
      </div>
      <div id={panelId} hidden={!isOpen}>
        {isOpen && (
          <div className="grid min-w-0 gap-3 border-t pt-3 sm:grid-cols-3">
            {showStatus && (
              <Select label="Status" value={filters.status}
                onValueChange={(value) => onChange('status', SERVICE_APPOINTMENT_STATUSES.find((status) => status === value) ?? '')}>
                <option value="">All statuses</option>
                {SERVICE_APPOINTMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
                ))}
              </Select>
            )}
            <Select label="Branch" value={filters.branchId} onValueChange={(value) => onChange('branchId', value)}>
              <option value="">All accessible branches</option>
              {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </Select>
            <DatePicker label="Scheduled date" name="scheduledDateFilter"
              value={filters.date} onChange={(date) => onChange('date', date)} />
            {activeFilterCount > 0 && (
              <div className="col-span-full flex justify-end">
                <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClear}>Clear filters</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
