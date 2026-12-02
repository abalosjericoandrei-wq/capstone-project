'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  deletePaymentRecipientAction,
  savePaymentRecipientAction,
} from '@/data/actions/system-settings';
import { useInvalidateAdminSystemSettingsQuery } from '@/data/commerce/admin-system-settings-client';
import { useInvalidateCheckoutOptionsQuery } from '@/data/commerce/checkout-options-client';
import {
  cleanupSystemSettingsAsset,
  uploadSystemSettingsAsset,
} from '@/data/commerce/system-settings-client';
import type { AdminPaymentRecipient } from '@/data/commerce/system-settings';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';

export function PaymentRecipientForm({ recipient, onClose }: {
  recipient: AdminPaymentRecipient | null;
  onClose: () => void;
}) {
  const formId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeQr, setRemoveQr] = useState(false);
  const savedQrUrl = removeQr ? null : recipient?.paymentQrUrl;
  const qrUrl = previewUrl ?? savedQrUrl;

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);


  const router = useRouter();
  const invalidateSettings = useInvalidateAdminSystemSettingsQuery();
  const invalidateCheckoutOptions = useInvalidateCheckoutOptionsQuery();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    if (busy) return;
    setBusy(true);
    setError(null);
    const formData = new FormData(event.currentTarget);
    const paymentMethodName = String(formData.get('paymentMethodName') ?? '').trim();
    if (!paymentMethodName) {
      setError('Enter a payment method name.');
      setBusy(false);
      return;
    }
    const method = paymentMethodName.toLowerCase();
    // The provider remains the legacy order and QR storage category.
    const provider = recipient?.provider ?? (
      method === 'gcash' || method === 'maya' ? 'gcash'
        : /\bcards?\b/.test(method) ? 'card' : 'bank_transfer'
    );
    const uploadedPaths: string[] = [];

    try {
      let paymentQrPath = removeQr ? null : recipient?.paymentQrPath ?? null;
      const file = formData.get('paymentQr');
      if (file instanceof File && file.size > 0) {
        const upload = await uploadSystemSettingsAsset(file, 'payment-qr', provider);
        if (upload.error || !upload.path) {
          throw new Error(upload.error ?? 'Could not upload this QR image.');
        }
        uploadedPaths.push(upload.path);
        paymentQrPath = upload.path;
      }


      const result = await savePaymentRecipientAction({
        id: recipient?.id ?? null,
        provider,
        paymentMethodName,
        recipientName: formData.get('recipientName'),
        accountNumber: formData.get('accountNumber'),
        instructions: String(formData.get('instructions') ?? '').trim() || null,
        paymentQrPath,
        active: formData.get('active') === 'on',
      });
      if (!result.success) throw new Error(result.error);

      markSaved();
      uploadedPaths.length = 0;
      await Promise.all([invalidateSettings(), invalidateCheckoutOptions()]);
      toast.success(`${paymentMethodName} account saved.`);
      if (result.data.warning) toast.warning(result.data.warning);
      onClose();
      router.refresh();
    } catch (submitError) {
      console.error('Could not save a payment recipient.', submitError);
      const cleanupResults = await Promise.all(
        uploadedPaths.map(cleanupSystemSettingsAsset)
      );
      const cleanupFailed = cleanupResults.some((cleaned) => !cleaned);
      const message = submitError instanceof Error
        ? submitError.message
        : 'Could not save payment recipient details.';
      const finalMessage = cleanupFailed
        ? `${message} An unused uploaded QR image could not be removed.`
        : message;
      setError(finalMessage);
      toast.error(finalMessage);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!recipient || busy || !window.confirm('Remove this payment account?')) return;
    setBusy(true);
    setError(null);
    try {
      const result = await deletePaymentRecipientAction(recipient.id);
      if (!result.success) throw new Error(result.error);
      await Promise.all([invalidateSettings(), invalidateCheckoutOptions()]);
      toast.success(`${recipient.paymentMethodName} account removed.`);
      if (result.data.warning) toast.warning(result.data.warning);
      onClose();
      router.refresh();
    } catch (removeError) {
      const message = removeError instanceof Error
        ? removeError.message
        : 'Could not remove this payment account.';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={recipient ? 'Edit payment account' : 'Add payment account'}
      onClose={() => { if (!busy) onClose(); }}
      footer={(
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {recipient && (
            <Button type="button" variant="outline" className="text-destructive" onClick={remove} disabled={busy}>Remove</Button>
          )}
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            <Button type="button" variant="outline" data-admin-cancel onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" form={formId} loading={busy} disabled={busy}>Save account</Button>
          </div>
        </div>
      )}
    >
      <form id={formId} data-admin-edit className="space-y-4" onSubmit={submit}>
        <Input
          name="paymentMethodName"
          label="Payment method"
          placeholder="e.g. GCash, Maya, BDO, BPI"
          defaultValue={recipient?.paymentMethodName ?? ''}
          maxLength={120}
          required
          disabled={busy}
        />
        <Input name="recipientName" label="Account name" defaultValue={recipient?.recipientName ?? ''} maxLength={120} required disabled={busy} />
        <Input
          name="accountNumber"
          label="Account number"
          placeholder="e.g. 0917 123 4567 or 1234-5678-90"
          defaultValue={recipient?.accountNumber ?? ''}
          maxLength={500}
          required
          disabled={busy}
        />
        <Textarea
          name="instructions"
          label="Instructions (optional)"
          placeholder="Optional payment instructions customers should see at checkout"
          defaultValue={recipient?.instructions ?? ''}
          maxLength={500}
          rows={3}
          disabled={busy}
        />
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="active" defaultChecked={recipient?.active ?? true} className="size-4 accent-primary" disabled={busy} />
          Active at checkout
        </label>
        {qrUrl && (
          <Image src={qrUrl} alt="Payment QR code preview" width={320} height={320} unoptimized className="mx-auto size-48 max-w-full rounded-md border bg-white object-contain" />
        )}
        <Input
          ref={fileRef}
          name="paymentQr"
          label="Payment QR image (optional)"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          helperText="JPG, PNG, or WebP, up to 5 MB."
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            setPreviewUrl(file ? URL.createObjectURL(file) : null);
          }}
        />
        {(qrUrl || removeQr) && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => {
            if (fileRef.current) fileRef.current.value = '';
            setPreviewUrl(null);
            if (!previewUrl) setRemoveQr(!removeQr);
          }}>
            {previewUrl ? 'Clear selected image' : removeQr ? 'Restore saved QR' : 'Remove QR'}
          </Button>
        )}
        <span hidden data-admin-edit-value={removeQr ? 'remove' : 'keep'} />
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
