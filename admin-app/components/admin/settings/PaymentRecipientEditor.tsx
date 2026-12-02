'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Plus, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getPaymentProviderLabel } from '@/data/commerce/payment-recipients';
import type { AdminPaymentRecipient } from '@/data/commerce/system-settings';
import { PaymentRecipientForm } from './PaymentRecipientForm';

export function PaymentRecipientEditor({ recipients }: { recipients: AdminPaymentRecipient[] }) {
  const [selection, setSelection] = useState<{ recipient: AdminPaymentRecipient | null } | null>(null);

  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Payment accounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage the accounts and QR codes available at checkout.</p>
        </div>
        <Button type="button" className="w-full sm:w-auto" onClick={() => setSelection({ recipient: null })}>
          <Plus className="size-4" aria-hidden="true" /> Add account
        </Button>
      </header>
      {recipients.length ? (
        <ul className="divide-y rounded-lg border">
          {recipients.map((recipient) => (
            <li key={recipient.id} className="flex items-start gap-3 p-3 sm:items-center sm:p-4">
              <Button
                type="button"
                variant="outline"
                size={null}
                className="size-12 shrink-0 overflow-hidden rounded-md p-0"
                aria-label={`Open payment account for ${recipient.recipientName}`}
                onClick={() => setSelection({ recipient })}
              >
                {recipient.paymentQrUrl ? (
                  <Image src={recipient.paymentQrUrl} alt="" width={48} height={48} unoptimized className="size-full bg-white object-contain" />
                ) : (
                  <QrCode className="size-5 text-muted-foreground" aria-hidden="true" />
                )}
              </Button>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{getPaymentProviderLabel(recipient.provider)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${recipient.active ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' : 'bg-muted text-muted-foreground'}`}>
                    {recipient.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="break-words font-medium">{recipient.recipientName}</p>
                <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{recipient.accountDetails}</p>
              </div>
              <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setSelection({ recipient })}>Edit</Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No payment accounts configured yet.</p>
      )}
      {selection && <PaymentRecipientForm recipient={selection.recipient} onClose={() => setSelection(null)} />}
    </section>
  );
}
