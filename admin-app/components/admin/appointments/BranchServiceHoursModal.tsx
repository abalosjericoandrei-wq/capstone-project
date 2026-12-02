'use client';

import { useId, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { getBranchServiceHoursAction, saveBranchServiceHoursAction } from '@/data/actions/service-availability';
import { customerServiceAvailabilityQueryKey } from '@/data/appointments/query-keys';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type ScheduleDay = {
  dayOfWeek: number;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
};

export function BranchServiceHoursModal({ branch, userId, onClose }: {
  branch: { id: string; name: string };
  userId: string;
  onClose: () => void;
}) {
  const formId = useId();
  const queryClient = useQueryClient();
  const queryKey = ['branch-service-hours', userId, branch.id] as const;
  const hoursQuery = useQuery({
    queryKey,
    retry: false,
    queryFn: async () => {
      const result = await getBranchServiceHoursAction(branch.id);
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
  });
  const [draft, setDraft] = useState<ScheduleDay[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const schedule = draft ?? DAYS.map((_, dayOfWeek) => {
    const saved = hoursQuery.data?.find((hour) => hour.day_of_week === dayOfWeek);
    return {
      dayOfWeek,
      isOpen: saved?.is_open ?? false,
      opensAt: saved?.opens_at?.slice(0, 5) ?? '08:00',
      closesAt: saved?.closes_at?.slice(0, 5) ?? '18:00',
    };
  });

  function updateDay(dayOfWeek: number, patch: Partial<ScheduleDay>) {
    setDraft((current) =>
      (current ?? schedule).map((day) => day.dayOfWeek === dayOfWeek ? { ...day, ...patch } : day)
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !hoursQuery.data) return;
    const markSaved = prepareAdminFormSave(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await saveBranchServiceHoursAction({ branchId: branch.id, hours: schedule });
      if (!result.success) {
        setError(result.error);
        return;
      }
      markSaved();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: customerServiceAvailabilityQueryKey }),
      ]);
      toast.success('Branch service hours saved.');
      onClose();
    } catch (saveError) {
      console.error('Could not save branch service hours.', saveError);
      setError('Branch service hours could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="Weekly hours" onClose={() => { if (!busy) onClose(); }}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" data-admin-cancel disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} loading={busy} disabled={!hoursQuery.data}>Save service hours</Button>
        </div>
      }
    >
      <p className="mb-2 inline-flex rounded-full bg-muted px-3 py-1 text-sm font-medium">{branch.name}</p>
      <p className="mb-4 text-sm text-muted-foreground">Set the weekly hours used for appointment availability. Times use Philippine time.</p>
      {hoursQuery.isPending && <p role="status">Loading weekly hours…</p>}
      {hoursQuery.isError && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">{hoursQuery.error.message}</p>
          <Button type="button" variant="outline" onClick={() => void hoursQuery.refetch()}>Retry</Button>
        </div>
      )}
      {hoursQuery.data && (
        <form id={formId} data-admin-edit className="space-y-3" onSubmit={submit}>
          {hoursQuery.data.length === 0 && (
            <p className="text-sm text-muted-foreground">Save a weekly schedule to make appointment times available to customers.</p>
          )}
          <div className="divide-y rounded-lg border">
            {schedule.map((day) => (
              <div key={day.dayOfWeek} className="grid gap-3 p-3 sm:grid-cols-[minmax(8rem,1fr)_2fr] sm:items-center">
                <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={day.isOpen}
                    disabled={busy}
                    onChange={(event) => updateDay(day.dayOfWeek, { isOpen: event.target.checked })}
                    className="size-4 accent-primary"
                  />
                  <span>{DAYS[day.dayOfWeek]}</span>
                  <span className="text-xs text-muted-foreground">
                    {day.isOpen ? 'Open' : 'Closed'}
                  </span>
                </label>
                {day.isOpen ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      type="time"
                      label="Opens"
                      helperText="Opening time, Philippine time."
                      value={day.opensAt}
                      disabled={busy}
                      required
                      onChange={(event) => updateDay(day.dayOfWeek, { opensAt: event.target.value })}
                    />
                    <Input
                      type="time"
                      label="Closes"
                      helperText="Closing time, Philippine time."
                      value={day.closesAt}
                      disabled={busy}
                      required
                      onChange={(event) => updateDay(day.dayOfWeek, { closesAt: event.target.value })}
                    />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No appointment slots on this day.</p>
                )}
              </div>
            ))}
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </form>
      )}
    </Modal>
  );
}
