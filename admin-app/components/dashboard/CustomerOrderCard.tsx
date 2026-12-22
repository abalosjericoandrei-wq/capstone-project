'use client';

import { ProductImage } from '@/components/shop/ProductImage';
import { CustomerOrderLink } from "@/components/dashboard/CustomerOrderLink";
import { Package } from 'lucide-react';
import { OrderStatusBadge } from '@/components/commerce/OrderStatusBadge';
import { ProductPrice } from '@/components/shop/ProductPrice';
import { CustomerOrderReviewActions } from '@/components/dashboard/CustomerOrderReviewActions';
import type { CustomerOrder } from '@/data/commerce/customer-orders';
import { formatPhp, slugify } from '@/lib/commerce';
import { OrderHistorySummary } from './OrderHistorySummary';

const orderDate = new Intl.DateTimeFormat('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
});

function variantLabel(item: CustomerOrder['items'][number]) {
  const name = item.variant_name.trim();
  return slugify(name) === slugify(item.product_name) || /^default( variant)?$/i.test(name) ? '' : name;
}

export function CustomerOrderCard({
  order,
  isPlaced,
  showDetailsLink = true,
}: {
  order: CustomerOrder;
  isPlaced: boolean;
  showDetailsLink?: boolean;
}) {
  const noLongerDue = order.status === 'expired' || order.status === 'cancelled';
  const needsPayment = showDetailsLink && (
    order.status === 'awaiting_payment' ||
    ((order.payment_method === 'online' ||
      (order.payment_method === 'home_credit' &&
        order.home_credit_downpayment_due_minor > 0)) &&
      order.status === 'awaiting_confirmation'));
  const reviewItems = order.status === 'completed'
    ? order.items.flatMap((item) =>
        item.productId
          ? [{
              id: item.productId,
              name: showDetailsLink ? [item.product_name, variantLabel(item)].filter(Boolean).join(' · ')
                : `${item.product_name} · ${item.variant_name}`,
              orderItemId: item.id,
            }]
          : []
      )
    : [];

  if (showDetailsLink) {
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
        <ul className="space-y-2 text-sm">
          {order.items.map(item => (
            <li key={item.id} className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
              <div className="row-span-2 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border bg-secondary sm:row-span-1">
                {item.imageUrl ? (
                  <ProductImage path={null} srcOverride={item.imageUrl} alt="" sizes="64px" className="w-full" />
                ) : <Package className="size-5 text-muted-foreground" aria-hidden="true" />}
              </div>
              <div>
                <p className="font-semibold">{item.product_name}</p>
                <p className="text-xs text-muted-foreground">
                  {[variantLabel(item), 'Qty ' + item.quantity].filter(Boolean).join(' · ')}
                </p>
              </div>
              <ProductPrice priceMinor={item.unit_price_minor * item.quantity}
                listPriceMinor={item.regular_unit_price_minor * item.quantity}
                className="min-w-0 tabular-nums sm:max-w-60 sm:justify-end" />
            </li>
          ))}
        </ul>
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
            {order.order_source === 'online' && reviewItems.length > 0 && (
              <CustomerOrderReviewActions compact orderId={order.id} orderNumber={order.order_number} items={reviewItems} />
            )}
            <CustomerOrderLink orderId={order.id} aria-label={`View details for order ${order.order_number}`}
              className="inline-flex min-h-9 items-center justify-center rounded-md bg-primary-action px-3 text-sm font-medium text-primary-foreground hover:bg-primary-action-hover">
              View details
            </CustomerOrderLink>
          </div>
        </footer>
      </li>
    );
  }

  return (
    <li className="rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-primary">
            <Package className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">{order.order_number}</h2>
            <p className="text-sm text-muted-foreground">
              {new Date(order.created_at).toLocaleDateString('en-PH')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <OrderStatusBadge status={order.status} />
        </div>
      </div>
      {isPlaced && order.status === 'awaiting_confirmation' && (
        <p
          className="mt-4 rounded-lg border border-white/15 bg-[#264653] p-4 text-sm text-[#f4ede4]"
          role="status"
        >
          Order {order.order_number} was placed. Staff will review it before stock is reserved.
        </p>
      )}
      <ul className="mt-4 space-y-2 border-y py-4 text-sm">
        {order.items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex aspect-[4/3] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-stone-200/80 bg-secondary sm:w-20">
                {item.imageUrl ? (
                  <ProductImage path={null} srcOverride={item.imageUrl} alt="" sizes="(min-width: 640px) 80px, 72px" className="w-full" />
                ) : (
                  <Package className="size-5 text-stone-500" aria-hidden="true" />
                )}
              </div>
              <p className="min-w-0 break-words">{item.product_name} &middot; {item.variant_name} &times; {item.quantity}</p>
            </div>
            <ProductPrice
              priceMinor={item.unit_price_minor * item.quantity}
              listPriceMinor={item.regular_unit_price_minor * item.quantity}
              className="shrink-0 justify-end text-right"
            />
          </li>
        ))}
      </ul>
      <div className="grid gap-3 pt-4 text-sm sm:grid-cols-2">
        <p>
          <span className="text-muted-foreground">Fulfillment:</span>{' '}
          {order.fulfillment === 'pickup'
            ? `Pickup at ${order.branch_name}`
            : `Delivery to ${order.delivery_zone_name}`}
        </p>
        <p>
          <span className="text-muted-foreground">Payment:</span>{' '}
          {order.pickup_card_payment_name ? `${order.pickup_card_payment_name} (store pickup)` : order.payment_method.replaceAll('_', ' ')}
        </p>
        <p>
          <span className="text-muted-foreground">Total:</span> {formatPhp(order.total_minor)}
        </p>
        {order.discount_total_minor > 0 && (
          <p>
            <span className="text-muted-foreground">
              Discount{order.applied_coupon_code ? ` (${order.applied_coupon_code})` : ''}:
            </span>{' '}
            -{formatPhp(order.discount_total_minor)}
          </p>
        )}
        {order.reservation_due_minor > 0 && (
          <p>
            <span className="text-muted-foreground">Reservation:</span>{' '}
            {formatPhp(order.reservation_due_minor)}
            {noLongerDue ? ' (no longer due)' : order.payment_method === 'online' ? ' online' : ' at store'}
          </p>
        )}
        <p>
          <span className="text-muted-foreground">{noLongerDue ? "Store payment amount:" : "Due at store:"}</span>{' '}
          {formatPhp(
            order.balance_due_minor +
              (order.payment_method === 'online' ? 0 : order.reservation_due_minor)
          )}{noLongerDue && ' (no longer due)'}
        </p>
        {order.online_due_minor > 0 && (
          <p>
            <span className="text-muted-foreground">{noLongerDue ? "Online payment amount:" : "Online payment due:"}</span>{' '}
            {formatPhp(order.online_due_minor)}{noLongerDue && ' (no longer due)'}
          </p>
        )}
        {order.home_credit_downpayment_due_minor > 0 && (
          <p>
            <span className="text-muted-foreground">{noLongerDue ? "Home Credit downpayment:" : "Home Credit downpayment due:"}</span>{' '}
            {formatPhp(order.home_credit_downpayment_due_minor)}{noLongerDue && ' (no longer due)'}
          </p>
        )}
      </div>
      {order.status === 'completed' && (
          <section className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4">
            {order.invoiceNo && (
              <p className="text-sm">
                <span className="text-muted-foreground">Invoice number:</span> {order.invoiceNo}
              </p>
            )}
            <CustomerOrderLink orderId={order.id} receipt
              className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-medium hover:bg-accent">
              View / Print Receipt
            </CustomerOrderLink>
            {reviewItems.length > 0 && (
              <CustomerOrderReviewActions
                orderId={order.id}
                orderNumber={order.order_number}
                items={reviewItems}
              />
            )}
          </section>
      )}
    </li>
  );
}
