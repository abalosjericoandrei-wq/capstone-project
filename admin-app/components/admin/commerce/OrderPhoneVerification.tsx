'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Copy, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { useOrderCustomerContext } from '@/data/commerce/order-customer-context-client';
import type { StaffOrder } from '@/data/commerce/admin-orders';
import { formatConfirmationSlot } from '@/lib/customer-confirmation';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';

export function OrderPhoneVerification({ order, canMarkVerified, busy, disabled, error, onVerify }: {
  order: StaffOrder;
  canMarkVerified: boolean;
  busy: boolean;
  disabled: boolean;
  error: string | null;
  onVerify: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const profile = useAdminProfile();
  const context = useOrderCustomerContext(profile.id, order.customer_id,
    hasPermission(profile, PERMISSIONS.supportChatManage));
  const phone = order.contact_number?.trim();
  const verifiedBySms = order.phone_verification_status === 'otp_verified';
  const verified = verifiedBySms || order.phone_verification_status === 'manual_verified';
  const count = context.data?.completedOrders;
  const isRepeat = count != null && count > (order.status === 'completed' ? 1 : 0);
  const threadId = context.data?.threadId;
  const crmHref = order.customer_id && hasPermission(profile, PERMISSIONS.crmRead)
    ? '/admin/crm/' + order.customer_id : null;
  const messageHref = threadId ? '/admin/chats?thread=' + threadId : crmHref;

  async function copyNumber() {
    if (!phone) return;
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      toast.success('Phone number copied.');
    } catch {
      toast.error('Could not copy the number. Select it to copy manually.');
    }
  }

  return (
    <section className="min-w-0 space-y-3 rounded-xl border border-border/60 bg-background/60 p-4">
      <h3 className="text-sm font-semibold">Phone number verification</h3>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="break-all text-base font-semibold tabular-nums">{phone || 'No phone number'}</p>
          <span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (verified
            ? 'bg-teal-100 text-teal-950 dark:bg-teal-950 dark:text-teal-100'
            : 'bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100')}>
            {verified ? 'Verified' : 'Unverified'}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {verifiedBySms ? 'Verified by SMS code' : verified ? 'Staff verified'
            : order.order_number.startsWith('HIST-') ? 'Contact recorded on historical order'
              : order.order_source === 'walk_in' ? 'Walk-in contact recorded by staff'
              : canMarkVerified ? 'Confirm the number by call or SMS before marking it verified.'
                : order.phone_verification_status === 'manual_pending' ? 'Pending staff verification' : 'Verification was not required'}
        </p>
        {verified && order.phone_verified_at && (
          <time dateTime={order.phone_verified_at} className="block text-xs text-muted-foreground">
            {formatConfirmationSlot(order.phone_verified_at)}
          </time>
        )}
      </div>
      <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
        {count != null ? (
          <>
            <p className="font-medium">{isRepeat ? 'Repeat customer' : 'First-time customer'}</p>
            <p className="text-xs text-muted-foreground">{count} completed {count === 1 ? 'order' : 'orders'} in your scope</p>
          </>
        ) : (
          <p className="text-muted-foreground">
            {!order.customer_id ? 'No linked customer account' : context.isPending ? 'Loading order history' : 'Order history unavailable'}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {phone && <Button type="button" size="sm" variant="outline" onClick={() => void copyNumber()}>
          <Copy className="size-4" aria-hidden="true" /> {copied ? 'Copied' : 'Copy number'}
        </Button>}
        {messageHref && <Button asChild size="sm" variant="outline">
          <Link href={messageHref}><MessageSquare className="size-4" aria-hidden="true" />{threadId ? 'Message in CRM' : 'Open CRM profile'}</Link>
        </Button>}
        {canMarkVerified && <Button type="button" size="sm" variant="secondary" loading={busy} disabled={disabled} onClick={onVerify}>
          Mark as verified
        </Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
