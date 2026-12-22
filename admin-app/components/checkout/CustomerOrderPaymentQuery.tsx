'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { OrderPaymentPanel } from '@/components/checkout/OrderPaymentPanel';
import { CustomerOrderPaymentSkeleton } from '@/components/checkout/CustomerOrderPaymentSkeleton';
import { RealtimeStatus } from '@/components/realtime/RealtimeStatus';
import { useRealtimeChanges } from '@/components/realtime/useRealtimeChanges';
import {
  CustomerOrderPaymentQueryError,
  useCustomerOrderPaymentQuery,
  useInvalidateCustomerOrderPaymentQuery,
} from '@/data/commerce/customer-order-payment-client';
import { useInvalidateCustomerOrdersQuery } from '@/data/commerce/customer-orders-client';
import type { OrderDocument } from '@/types/commerce-order-tables';
import type { RealtimeTable } from '@/types/realtime';

const CUSTOMER_ORDER_PAYMENT_REALTIME_TABLES: readonly RealtimeTable[] = [
  'orders',
  'order_documents',
  'payment_recipients',
];

export function CustomerOrderPaymentQuery({
  userId,
  orderId,
  proof,
}: {
  userId: string;
  orderId: string;
  proof?: Pick<OrderDocument, "verification_status" | "rejection_reason" | "created_at">;
}) {
  const query = useCustomerOrderPaymentQuery(userId, orderId);
  const invalidatePayment = useInvalidateCustomerOrderPaymentQuery(userId, orderId);
  const invalidateOrders = useInvalidateCustomerOrdersQuery();
  const refreshOrder = useCallback(() => {
    void Promise.all([invalidatePayment(), invalidateOrders()]);
  }, [invalidateOrders, invalidatePayment]);
  const realtimeState = useRealtimeChanges(
    `customer-order-payment-${userId}-${orderId}`,
    CUSTOMER_ORDER_PAYMENT_REALTIME_TABLES,
    refreshOrder
  );

  if (!query.data && query.isPending) {
    return <CustomerOrderPaymentSkeleton realtimeState={realtimeState} />;
  }

  if (!query.data) {
    return (
      <section className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5">
        <div className="flex justify-end">
          <RealtimeStatus state={realtimeState} />
        </div>
        <h2 className="font-semibold">Payment details unavailable</h2>
        <p className="text-sm text-muted-foreground" role="alert">
          {query.error instanceof CustomerOrderPaymentQueryError
            ? query.error.message
            : 'Payment details could not be loaded. Please try again later.'}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
            Try again
          </Button>
          <Button asChild variant="link">
            <Link href="/orders">Return to orders</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Order payment</h2>
        <RealtimeStatus state={realtimeState} />
      </div>
      {query.isError && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
          Payment details could not be refreshed. Showing the last loaded information.
        </p>
      )}
      <OrderPaymentPanel
        details={query.data.details}
        serverClockOffsetMs={query.data.serverNow - query.dataUpdatedAt}
        userId={userId}
        orderId={orderId}
        proofReview={proof}
      />
    </div>
  );
}
