'use client';

import { CustomerOrderLink } from "@/components/dashboard/CustomerOrderLink";
import { OrderStatusBadge } from '@/components/commerce/OrderStatusBadge';
import type { CustomerOrder } from '@/data/commerce/customer-orders';
import { formatPhp } from '@/lib/commerce';
import { OrderHistorySummary } from './OrderHistorySummary';

import { CustomerOrderItems, CustomerOrderReviews, orderDate } from './CustomerOrderItems';

export function CustomerOrderCard({
  order,
  isPlaced,
}: {
  order: CustomerOrder;
  isPlaced: boolean;
}) {
  const needsPayment = (
    order.status === 'awaiting_payment' ||
    ((order.payment_method === 'online' ||
      (order.payment_method === 'home_credit' &&
        order.home_credit_downpayment_due_minor > 0)) &&
      order.status === 'awaiting_confirmation'));
  const secondary = 'inline-flex min-h-9 items-center justify-center rounded-md border px-3 text-sm font-medium hover:bg-accent';
  return (
    <li className="space-y-3 rounded-xl border bg-card p-3 wrap-anywhere sm:p-4 lg:px-5">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold sm:text-lg">
            {needsPayment ? (
              <CustomerOrderLink orderId={order.id} className="hover:underline">{order.order_number}</CustomerOrderLink>
            ) : order.order_number}
          </h2>
          <time dateTime={order.created_at} className="text-xs text-muted-foreground">{orderDate.format(new Date(order.created_at))}</time>
        </div>
        <OrderStatusBadge compact status={order.status} />
      </header>
      {isPlaced && order.status === 'awaiting_confirmation' && (
        <p role="status" className="text-sm text-muted-foreground">
          Order {order.order_number} was placed. Staff will review it before stock is reserved.
        </p>
      )}
      <CustomerOrderItems order={order} />
      <OrderHistorySummary order={order} />
      <footer data-chat-clearance className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div>
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            Order total <strong className="text-lg tabular-nums">{formatPhp(order.total_minor)}</strong>
          </p>
          {order.invoiceNo && <p className="text-xs text-muted-foreground">Invoice number: {order.invoiceNo}</p>}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {needsPayment && (
            <CustomerOrderLink orderId={order.id} className={secondary}>
              {order.status === 'awaiting_payment' ? 'Complete payment' : 'View payment'}
            </CustomerOrderLink>
          )}
          {order.status === 'completed' && (
            <CustomerOrderLink orderId={order.id} receipt className={secondary}>View / Print Receipt</CustomerOrderLink>
          )}
          <CustomerOrderReviews compact order={order} />
          <CustomerOrderLink orderId={order.id} aria-label={`View details for order ${order.order_number}`}
            className="inline-flex min-h-9 items-center justify-center rounded-md bg-primary-action px-3 text-sm font-medium text-primary-foreground hover:bg-primary-action-hover">
            View details
          </CustomerOrderLink>
        </div>
      </footer>
    </li>
  );
}
