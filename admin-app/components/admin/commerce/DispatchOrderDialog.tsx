'use client';

import { useState, type FormEvent } from 'react';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function DispatchOrderDialog({ onClose, onDispatch }: {
  onClose: () => void;
  onDispatch: (details: { riderName: string; trackingRef: string }) => Promise<string | undefined>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const markSaved = prepareAdminFormSave(form);
    const fields = new FormData(form);
    setBusy(true);
    setError(undefined);
    try {
      const failure = await onDispatch({
        riderName: String(fields.get('riderName') ?? ''),
        trackingRef: String(fields.get('trackingRef') ?? ''),
      });
      if (failure) setError(failure);
      else {
        markSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="Mark Out for Delivery" onClose={() => { if (!busy) onClose(); }}>
      <form data-admin-edit onSubmit={submit} className="space-y-4">
        <Input name="riderName" label="Rider name (optional)" maxLength={120} disabled={busy} />
        <Input name="trackingRef" label="Tracking or waybill reference (optional)" maxLength={120} disabled={busy} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>Mark Out for Delivery</Button>
          <Button type="button" variant="outline" data-admin-cancel disabled={busy} onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}
