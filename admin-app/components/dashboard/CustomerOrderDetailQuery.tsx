"use client";

import { CustomerOrderWarranty } from './CustomerOrderWarranty';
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
import { ArrowLeft, FileText } from "lucide-react";
import { SmartLink } from "@/components/ui/SmartLink";
import { OrderStatusBadge } from "@/components/commerce/OrderStatusBadge";
import type { CustomerOrder } from "@/data/commerce/customer-orders";
import { CustomerOrderLink } from "./CustomerOrderLink";
import { CustomerOrderItems, CustomerOrderReviews, orderDate } from "./CustomerOrderItems";
import { OrderPaymentSummary } from "./OrderHistorySummary";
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

export function OrderDetailsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4 wrap-anywhere">
      <SmartLink href="/orders" prefetch={true} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to orders
      </SmartLink>
      {children}
    </div>
  );
}

function orderProgress(order: CustomerOrder) {
  const dated = (message: string, date: string | null) =>
    message + (date ? " on " + orderDate.format(new Date(date)) : "") + ".";
  switch (order.status) {
    case "awaiting_payment":
      return order.documents?.some(doc => doc.kind === "payment_proof" && doc.verification_status !== "rejected")
        ? "Payment proof received. Awaiting confirmation." : "Complete the payment step below to proceed.";
    case "awaiting_confirmation": return "Your order is awaiting staff confirmation.";
    case "cancelled": return "Your order has been cancelled.";
    case "expired": return "The payment window has closed for this order.";
    case "completed": return dated("Your order was completed", order.completed_at);
    case "confirmed":
      if (order.fulfillment_status === "ready_for_pickup") return dated("Your order was marked ready for pickup", order.ready_for_pickup_at);
      if (order.fulfillment_status === "out_for_delivery") return dated("Your order was dispatched", order.dispatched_at);
      return dated("Your order was confirmed", order.confirmed_at);
  }
}

const section = "space-y-3 rounded-xl border bg-card p-4 sm:p-5";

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
  const pickup = order.fulfillment === "pickup";
  const address = pickup ? order.branchAddress :
    [order.address_line1, order.barangay, order.city, order.province, order.postal_code].filter(Boolean).join(", ") || order.delivery_zone_name;
  const status = order.status === "confirmed" &&
    (order.fulfillment_status === "ready_for_pickup" || order.fulfillment_status === "out_for_delivery")
    ? order.fulfillment_status : order.status;
  return (
    <>
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-3xl">Order #{order.order_number}</h1>
            <time dateTime={order.created_at} className="text-sm text-muted-foreground">{orderDate.format(new Date(order.created_at))}</time>
          </div>
          <OrderStatusBadge status={status} />
        </div>
        <p className="text-sm">{orderProgress(order)}</p>
      </header>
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
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
        <div className="min-w-0 space-y-4">
          {order.items.length > 0 && (
            <section className={section}>
              <h2 className="font-semibold">Order items</h2>
              <CustomerOrderItems order={order} detailed />
            </section>
          )}
          <section className={section}>
            <h2 className="font-semibold">Fulfillment details</h2>
            <div className="space-y-1 text-sm">
              <p className="font-medium">{pickup ? "Store pickup · " + order.branch_name : "Delivery"}</p>
              {order.customer_name && <p>{order.customer_name}</p>}
              {address && <p className="text-muted-foreground">{address}</p>}
            </div>
          </section>
          {completed && order.items.some(item => item.product_type === 'ebike') && (
            <CustomerOrderWarranty orderId={orderId} userId={userId} />
          )}
          {(order.invoiceNo || completed) && (
            <section data-chat-clearance className={section}>
              <h2 className="font-semibold">Order documents</h2>
              {order.invoiceNo && <p className="text-sm">Invoice number: {order.invoiceNo}</p>}
              {completed && (
                <CustomerOrderLink receipt orderId={order.id} className="inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-accent">
                  <FileText aria-hidden="true" className="size-4" /> View / Print Receipt
                </CustomerOrderLink>
              )}
            </section>
          )}
          {active && rejectedIds?.map((document) => (
            <div key={document.id} data-chat-clearance>
              <ReplaceRejectedOrderId
                orderId={order.id}
                documentId={document.id}
                reason={document.rejection_reason ?? ""}
                hasSelfie={Boolean(order.documents?.some(({ kind }) => kind === "selfie"))}
              />
            </div>
          ))}
        </div>
        <div className="min-w-0 space-y-4">
          <OrderPaymentSummary order={order} />
          {showPayment && (
            <CustomerOrderPaymentQuery userId={userId} orderId={orderId} proof={proof} />
          )}
          {!showPayment && proof?.verification_status === "approved" &&
            !["completed", "cancelled", "expired"].includes(order.status) && (
              <PaymentProofStatus approved />
            )}
          <CustomerOrderReviews order={order} />
        </div>
      </div>
    </>
  );
}
