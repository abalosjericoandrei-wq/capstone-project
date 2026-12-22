'use client';

import { NoteBlock } from '@/components/ui/NoteBlock';
import { paymentMethodLabel } from '@/lib/reports/order-sales-format';
import Image from 'next/image';
import { Package } from 'lucide-react';
import { formatOrderUnit } from '@/lib/order-unit-label';
import type { OrderPhysicalUnit } from '@/data/commerce/order-physical-units';
import { HomeCreditOrderSummary } from '@/components/admin/commerce/HomeCreditOrderSummary';
import { ProductPrice } from '@/components/shop/ProductPrice';
import { formatPhp, getProductImageUrl, productTypeLabel } from '@/lib/commerce';
import type { StaffOrder } from '@/data/commerce/admin-orders';

function formatOrderTimestamp(timestamp: string) {
  return new Date(timestamp).toLocaleString('en-PH', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
  });
}

export function OrderOverviewSections({
  order,
  storeDue,
  units,
}: {
  order: StaffOrder;
  storeDue: number;
  units: OrderPhysicalUnit[];
}) {
  const paymentClosed = order.status === "expired" || order.status === "cancelled";
  const proofSubmitted = order.documents.some((document) => document.kind === "payment_proof");
  const delivery = order.fulfillment === 'delivery';
  const address = [order.address_line1, order.barangay, order.city, order.province, order.postal_code]
    .filter(Boolean).join(', ');
  return (
    <div className="@container space-y-4 wrap-anywhere text-sm">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Order items</h3>
        <ul className="divide-y text-sm">
          {order.items.map((item) => {
            const imageUrl = getProductImageUrl(item.imagePath);
            const assigned = units.filter((unit) => unit.assigned && unit.order_item_id === item.id);
            return (
              <li key={item.id} className="flex items-start gap-3 py-2">
                <div className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-stone-50">
                  {imageUrl ? (
                    <Image src={imageUrl} alt="" fill sizes="64px" className="object-contain" />
                  ) : (
                    <Package className="size-6 text-stone-500" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1 grid gap-1 @lg:grid-cols-[1fr_auto] @lg:items-center">
                  <div>
                    <p className="break-words font-semibold">{item.product_name}</p>
                    <p className="break-words text-muted-foreground">{item.variant_name}</p>
                    <p className="break-words text-xs text-muted-foreground">
                      {productTypeLabel(item.product_type)}{item.sku && <> &middot; SKU {item.sku}</>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 @lg:flex-col @lg:items-end">
                    <p className="text-muted-foreground">{formatPhp(item.unit_price_minor)} each &times; {item.quantity}</p>
                    <ProductPrice
                      priceMinor={item.unit_price_minor * item.quantity}
                      listPriceMinor={item.regular_unit_price_minor * item.quantity}
                      className="justify-end text-right"
                    />
                  </div>
                  {item.discount_name_snapshot && <p className="text-xs text-muted-foreground">{item.discount_name_snapshot}</p>}
                  {assigned.length > 0 && (
                    <ul aria-label="Assigned units" className="col-span-full space-y-1 break-words text-xs text-muted-foreground">
                      {assigned.map((unit) => <li key={unit.id}>{formatOrderUnit(unit)}</li>)}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="grid gap-4 border-t pt-3 @lg:grid-cols-2">
        <section className="space-y-2">
          <h3 className="font-semibold">Customer information</h3>
          <dl className="space-y-2">
            <DetailRow label="Customer" value={order.customer_name} />
            <DetailRow label="Contact number" value={order.contact_number} />
            {!delivery && address && <DetailRow label="Customer address" value={address} />}
          </dl>
        </section>
        <section className="space-y-2">
          <h3 className="font-semibold">Fulfillment information</h3>
          <dl className="space-y-2">
            <DetailRow label={delivery ? 'Delivery branch' : 'Pickup branch'} value={order.branch_name} />
            {delivery && address && <DetailRow label="Delivery address" value={address} />}
            {delivery && order.delivery_zone_name && <DetailRow label="Delivery zone" value={order.delivery_zone_name} />}
            {order.delivery_gateway_name && <DetailRow label="Border gateway" value={order.delivery_gateway_name} />}
            {order.delivery_distance_km != null && <DetailRow label="Delivery distance"
              value={`${order.delivery_distance_km.toFixed(2)} km${order.delivery_distance_estimated ? ' (estimated)' : ' via non-expressway route'}`} />}
            {order.delivery_latitude != null && order.delivery_longitude != null &&
              <div className="flex justify-between gap-2 text-muted-foreground">
                <dt>Delivery pin</dt><dd>
                <a href={`https://www.google.com/maps/search/?api=1&query=${order.delivery_latitude},${order.delivery_longitude}`}
                  target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-2">
                  View pin on map
                </a>
              </dd></div>}
            {order.fulfillment === 'delivery' && <DetailRow label="Delivery fee" value={formatPhp(order.delivery_fee_minor)} />}
          </dl>
          <dl className="flex flex-wrap gap-x-5 gap-y-2">
              <DetailRow label="Placed" value={formatOrderTimestamp(order.created_at)} />
              {order.completed_at && <DetailRow label="Completed" value={formatOrderTimestamp(order.completed_at)} />}
              {order.cancelled_at && <DetailRow label="Cancelled" value={formatOrderTimestamp(order.cancelled_at)} />}
          </dl>
          <p className="text-xs text-muted-foreground">All times in Philippine time</p>
        </section>
      </div>
      <section className="space-y-3 border-t pt-3">
        <h3 className="font-semibold">Payment information</h3>
        <dl className="grid gap-3 @xs:grid-cols-2 @xl:grid-cols-3">
          <DetailRow label="Checkout method" value={order.pickup_card_payment_name
            ? `${order.pickup_card_payment_name} (store pickup)`
            : paymentMethodLabel(order.payment_method, order.payment_provider)} />
          {paymentClosed && (
            <DetailRow label="Payment" value={order.status === 'expired' ? 'Payment window expired' : 'Order cancelled'} />
          )}
          {order.paymentRecipientName && (
            <DetailRow label="Recipient" value={order.paymentRecipientName} />
          )}
          {order.payment_reference && (
            <DetailRow label="Reference" value={order.payment_reference} />
          )}
          {order.discount_total_minor > 0 && (
            <DetailRow
              label={`Discount${order.applied_coupon_code ? ` · ${order.applied_coupon_code}` : ''}`}
              value={`-${formatPhp(order.discount_total_minor)}`}
              emphasis
            />
          )}
          {order.order_source === 'walk_in' && order.cash_tendered_minor !== null && (
            <DetailRow
              label="Cash tendered · Change"
              value={`${formatPhp(order.cash_tendered_minor)} · ${formatPhp(
                order.cash_tendered_minor - order.total_minor
              )}`}
            />
          )}
          {!paymentClosed && order.reservation_due_minor > 0 && (
            <DetailRow
              label="Reservation"
              value={`${formatPhp(order.reservation_due_minor)}${
                order.payment_method === 'online'
                  ? !proofSubmitted
                    ? ' · payment proof pending'
                    : ' · online proof submitted'
                  : order.payment_method === 'home_credit'
                    ? ' · Home Credit reservation component'
                    : ' · due at store'
              }`}
            />
          )}
          {!paymentClosed && order.payment_method === 'online' && order.order_source === 'online' && (
            <DetailRow label="Online payment due" value={formatPhp(order.online_due_minor)} />
          )}
          {!paymentClosed && order.home_credit_downpayment_due_minor > 0 && (
            <DetailRow
              label="Home Credit downpayment"
              value={`${formatPhp(order.home_credit_downpayment_due_minor)}${
                !proofSubmitted
                  ? ' · payment proof pending'
                  : ' · online proof submitted'
              }`}
            />
          )}
          {order.homeCreditDetails && (
            <HomeCreditOrderSummary details={order.homeCreditDetails} totalMinor={order.total_minor} />
          )}
          {!paymentClosed && (order.payment_method === 'home_credit' ? (
            !order.homeCreditDetails && (
              <DetailRow
                label="Home Credit balance before processing"
                value={formatPhp(order.balance_due_minor)}
              />
            )
          ) : (
            <DetailRow label={order.fulfillment === "delivery" ? "Due on delivery" : "Due at store"} value={formatPhp(storeDue)} />
          ))}
          <DetailRow label="Order total" value={formatPhp(order.total_minor)} emphasis />
        </dl>
      </section>
      <NoteBlock label="Historical order note" value={order.historicalNote} />
    </div>
  );
}

function DetailRow({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={emphasis ? 'font-bold text-primary' : 'font-medium'}>{value}</dd>
    </div>
  );
}
