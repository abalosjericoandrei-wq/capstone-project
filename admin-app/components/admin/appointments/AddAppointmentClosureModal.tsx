'use client';

import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { createServiceAppointmentClosureAction } from '@/data/actions/service-appointment-closures';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function AddAppointmentClosureModal({ branch, branches, date, today, onClose, onChanged }: {
  branch: { id: string; name: string };
  branches: { id: string; name: string }[];
  date: string;
  today: string;
  onClose: () => void;
  onChanged: (date: string) => Promise<unknown>;
}) {
  const formId = useId();
  const [startsOn, setStartsOn] = useState(date);
  const [endsOn, setEndsOn] = useState(date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [selectedBranchIds, setSelectedBranchIds] = useState([branch.id]);
  const [savedBranchIds, setSavedBranchIds] = useState<string[]>([]);
  const selectableBranchIds = branches.map(({ id }) => id).filter((id) => !savedBranchIds.includes(id));
  const allSelected = selectedBranchIds.length === selectableBranchIds.length;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || selectedBranchIds.length === 0) return;
    const markSaved = prepareAdminFormSave(event.currentTarget);
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await createServiceAppointmentClosureAction({
        branchIds: selectedBranchIds,
        startsAt: `${startsOn}T${data.get('startsAt')}:00+08:00`,
        endsAt: `${endsOn}T${data.get('endsAt')}:00+08:00`,
        reason: String(data.get('reason') ?? ''),
      });
      if (!result.success) {
        setError(Object.values(result.fieldErrors ?? {}).flat().join(' ') || result.error);
        return;
      }
      const { savedBranchIds: saved, errors } = result.data;
      if (saved.length > 0) {
        setSavedBranchIds((current) => [...current, ...saved]);
        setSelectedBranchIds((current) => current.filter((id) => !saved.includes(id)));
        toast.success(saved.length === 1 ? 'Branch closure added.' : `Closure added to ${saved.length} branches.`);
      }
      if (errors.length > 0) setError(errors.join('\n'));
      else markSaved();
      if (saved.length > 0) await onChanged(startsOn);
      if (errors.length === 0) onClose();
    } catch {
      setError('Branch closure could not be added. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="Add branch closure" onClose={() => { if (!busy) onClose(); }}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" data-admin-cancel disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} disabled={selectedBranchIds.length === 0} loading={busy}>Add closure</Button>
        </div>
      }
    >
      <form id={formId} data-admin-edit className="space-y-4" onSubmit={submit}>
        {branches.length === 1 ? (
          <p className="inline-flex rounded-full bg-muted px-3 py-1 text-sm font-medium">{branch.name}</p>
        ) : (
          <fieldset disabled={busy} className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">Branches</legend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {selectedBranchIds.length} of {branches.length} selected
              </p>
              <Button type="button" variant="outline" size="sm"
                onClick={() => setSelectedBranchIds(allSelected ? [] : selectableBranchIds)}>
                {allSelected ? 'Clear selection' : 'Select all'}
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {branches.map(({ id, name }) => (
                <label key={id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <input type="checkbox" name="branchIds" value={id} className="size-4 shrink-0 accent-primary"
                    checked={selectedBranchIds.includes(id)} disabled={savedBranchIds.includes(id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSelectedBranchIds((current) => checked ? [...current, id] : current.filter((value) => value !== id));
                    }} />
                  <span>{name}{savedBranchIds.includes(id) && ' (closure added)'}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <p className="text-sm text-muted-foreground">
          Times are in Philippine time. Use 30-minute boundaries and reschedule confirmed appointments before blocking their slots.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <DatePicker label="Starts on" name="closureStartsOn" value={startsOn} min={today}
            onChange={(value) => { setStartsOn(value); if (value > endsOn) setEndsOn(value); }} required disabled={busy} />
          <Input type="time" label="Starts at" name="startsAt" step={1800} required disabled={busy} />
          <DatePicker label="Ends on" name="closureEndsOn" value={endsOn} onChange={setEndsOn}
            min={startsOn || today} required disabled={busy} />
          <Input type="time" label="Ends at" name="endsAt" step={1800} required disabled={busy} />
        </div>
        <Input label="Reason (optional)" name="reason" maxLength={300} disabled={busy}
          helperText="Only staff can see this note." />
        {error && <p className="whitespace-pre-line text-sm text-destructive" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
