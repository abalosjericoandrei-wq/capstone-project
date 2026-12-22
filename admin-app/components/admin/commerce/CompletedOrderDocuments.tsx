'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { saveOrderCertificateAction, saveOrderInvoiceAction } from '@/data/actions/order-documents';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type Props = {
  orderId: string;
  invoiceNo: string | null;
  certificateNo: string | null;
  bikeCount: number;
  canManage: boolean;
  onDataChanged: () => void;
};

function DocumentNumber({ orderId, certificate, initial, canManage, onDataChanged }:
  Pick<Props, 'orderId' | 'canManage' | 'onDataChanged'> & { certificate?: boolean; initial: string | null }) {
  const label = certificate ? 'Certificate number' : 'Invoice number';
  const [number, setNumber] = useState(initial ?? '');
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const value = number.trim();
  const unchanged = !value || value === saved;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || unchanged) return;
    pending.current = true;
    setBusy(true);
    try {
      const markSaved = prepareAdminFormSave(event.currentTarget);
      const result = certificate
        ? await saveOrderCertificateAction({ orderId, certificateNo: value, expected: saved })
        : await saveOrderInvoiceAction({ orderId, invoiceNo: value });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      markSaved();
      setSaved(value);
      toast.success(label + ' saved.');
      onDataChanged();
    } catch {
      toast.error('Could not save the ' + label.toLowerCase() + '.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!canManage) return <p className="text-sm wrap-anywhere">{label} · {initial || 'Not recorded'}</p>;
  return (
    <form data-admin-edit className="flex min-w-0 flex-col gap-2 @sm:flex-row @sm:items-end" onSubmit={save}>
      <Input label={label} containerClassName="flex-1" value={number} maxLength={80} required disabled={busy}
        onChange={event => setNumber(event.target.value)} />
      <Button type="submit" loading={busy} disabled={busy || unchanged}>Save {label.toLowerCase()}</Button>
    </form>
  );
}

export function CompletedOrderDocuments({ invoiceNo, certificateNo, bikeCount, ...props }: Props) {
  return (
    <section className="@container space-y-3 border-t pt-4 text-sm">
      <h3 className="font-semibold">Sales documents</h3>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-medium">Sales Receipt</h4>
          <Button asChild size="sm" variant="outline">
            <Link href={`/admin/orders/${props.orderId}/receipt`} prefetch={false}>Print Receipt</Link>
          </Button>
        </div>
        <DocumentNumber key={'invoice:' + invoiceNo} initial={invoiceNo} {...props} />
      </div>
      {bikeCount > 0 && (
        <div className="space-y-2 border-t pt-3">
          <h4 className="font-medium">Certificate of Ownership</h4>
          {bikeCount > 1 && <p className="text-muted-foreground">One certificate covers all {bikeCount} e-bikes in this order.</p>}
          <DocumentNumber key={'certificate:' + certificateNo} initial={certificateNo} certificate {...props} />
        </div>
      )}
    </section>
  );
}
