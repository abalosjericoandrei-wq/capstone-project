"use client";

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { cancellationReasonSchema } from "@/lib/validations/cancellation-reason";

export function CancellationReasonDialog({ title, description, onClose, onConfirm }: {
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<string | undefined>;
}) {
  const editForm = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const parsed = cancellationReasonSchema.safeParse(reason);

  async function confirm() {
    if (!parsed.success || busy) return;
    const markSaved = prepareAdminFormSave(editForm.current);
    setBusy(true);
    setError(undefined);
    try {
      const failure = await onConfirm(parsed.data);
      if (failure) setError(failure);
      else {
        markSaved();
        onClose();
      }
    } catch {
      setError("Could not confirm cancellation. Check the current status before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={title} onClose={() => { if (!busy) onClose(); }}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={busy} data-admin-cancel onClick={onClose}>Go back</Button>
          <Button type="button" variant="destructive" disabled={!parsed.success} loading={busy} onClick={confirm}>
            Confirm cancellation
          </Button>
        </div>
      }
    >
      <form data-admin-edit ref={editForm} className="space-y-3" onSubmit={(event) => { event.preventDefault(); void confirm(); }}>
        <p className="text-sm text-muted-foreground">{description} The customer can see this reason.</p>
        <Textarea label="Cancellation reason" value={reason} onChange={(event) => setReason(event.target.value)}
          rows={4} maxLength={1500} required disabled={busy} helperText="Enter at least 3 characters." />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </Modal>
  );
}
