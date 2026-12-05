"use client";

import { useRealtimeChanges } from "@/components/realtime/useRealtimeChanges";
import Link from "next/link";
import {
  cancellationRefundNote,
  requiresCancellationRefundNote,
} from "@/lib/order-cancellation-refund";
import { CancellationReason } from "@/components/commerce/CancellationReason";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCustomerSessionId } from "@/components/dashboard/CustomerSession";
import { CustomerOrderCard } from "@/components/dashboard/CustomerOrderCard";
import { ReplaceRejectedOrderId } from "@/components/dashboard/ReplaceRejectedOrderId";
import { PaymentProofStatus } from "@/components/checkout/PaymentProofStatus";
import { CustomerOrderPaymentQuery } from "@/components/checkout/CustomerOrderPaymentQuery";
import { Button } from "@/components/ui/Button";
import {
  customerOrdersOptions,
  customerReceiptOptions,
  useCustomerOrderDetailsOptions,
  useInvalidateCustomerOrdersQuery,
} from "@/data/commerce/customer-orders-client";

export function CustomerOrderDetailQuery({ orderId }: { orderId: string }) {
  const userId = useCustomerSessionId();
  const query = useQuery({
    ...useCustomerOrderDetailsOptions(userId, orderId),
    enabled: Boolean(userId),
    refetchOnMount: "always",
  });
  const invalidateOrders = useInvalidateCustomerOrdersQuery();
  useRealtimeChanges(
    "customer-order-detail-" + userId + "-" + orderId,
    userId ? ["orders", "order_invoices", "order_documents"] : [],
    invalidateOrders,
  );
  const order = userId ? query.data : undefined;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const options = customerOrdersOptions(userId);
    if (!queryClient.getQueryData(options.queryKey))
      void queryClient.prefetchInfiniteQuery(options);
  }, [queryClient, userId]);

  const completed = order?.status === "completed";
  useEffect(() => {
    if (userId && completed)
      void queryClient.prefetchQuery(customerReceiptOptions(userId, orderId));
  }, [completed, orderId, queryClient, userId]);

  if (!order && (query.isPending || !userId)) {
    return (
      <div
        role="status"
        aria-label="Loading order details"
        className="h-60 animate-pulse rounded-xl border bg-muted"
      />
    );
  }
  if (!order) {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-5">
        <p role="alert">
          {query.isError
            ? "Order details could not be loaded."
            : "This order is unavailable."}
        </p>
        {query.isError && (
          <Button variant="outline" onClick={() => void query.refetch()}>
            Try again
          </Button>
        )}
      </div>
    );
  }

  const active =
    order.status === "awaiting_payment" ||
    order.status === "awaiting_confirmation";
  const proof = order.documents?.find(({ kind }) => kind === "payment_proof");
  const rejectedIds = order.documents?.filter(
    ({ kind, verification_status }) =>
      kind === "identity" && verification_status === "rejected",
  );
  const showPayment =
    (order.payment_method === "online" ||
      order.home_credit_downpayment_due_minor > 0) &&
    active;
  return (
    <>
      {order.status === "cancelled" && (
        <CancellationReason reason={order.cancellation_reason}>
          {requiresCancellationRefundNote(order) && (
            <p className="mt-2 text-muted-foreground">
              {cancellationRefundNote}{" "}
              <Link href="/#branches" className="underline underline-offset-2">
                Find branch contact information
              </Link>
              .
            </p>
          )}
        </CancellationReason>
      )}
      {(order.status === "cancelled" || order.status === "expired") && (
        <p className="text-sm text-muted-foreground">
          Private documents automatically removed upon{" "}
          {order.status === "expired" ? "expiration" : "cancellation"}.
        </p>
      )}
      {active &&
        rejectedIds?.map((document) => (
          <ReplaceRejectedOrderId
            key={document.id}
            orderId={order.id}
            documentId={document.id}
            reason={document.rejection_reason ?? ""}
            hasSelfie={Boolean(
              order.documents?.some(({ kind }) => kind === "selfie"),
            )}
          />
        ))}
      {showPayment && (
        <CustomerOrderPaymentQuery
          userId={userId}
          orderId={orderId}
          proof={proof}
        />
      )}
      {!showPayment &&
        proof?.verification_status === "approved" &&
        !["completed", "cancelled", "expired"].includes(order.status) && (
          <PaymentProofStatus approved />
        )}

      <ul aria-label="Order details">
        <CustomerOrderCard
          order={order}
          isPlaced={false}
          showDetailsLink={false}
        />
      </ul>
    </>
  );
}
