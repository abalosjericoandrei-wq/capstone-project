'use client';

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
  }) + ' (Philippine time)';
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
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Items</h3>
        <ul className="space-y-3 text-sm">
          {order.items.map((item) => {
            const imageUrl = getProductImageUrl(item.imagePath);
            const assigned = units.filter((unit) => unit.assigned && unit.order_item_id === item.id);
            return (
              <li key={item.id} className="flex items-start gap-3 rounded-xl border bg-background p-3">
                <div className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-stone-50 sm:size-20">
                  {imageUrl ? (
                    <Image src={imageUrl} alt="" fill sizes="(min-width: 640px) 80px, 64px" className="object-cover" />
                  ) : (
                    <Package className="size-6 text-stone-500" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <p className="break-words font-semibold">{item.product_name}</p>
                    <p className="break-words text-muted-foreground">{item.variant_name}</p>
                    <p className="break-words text-xs text-muted-foreground">
                      {productTypeLabel(item.product_type)}{item.sku && <> &middot; SKU {item.sku}</>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-2">
                    <p className="text-muted-foreground">{formatPhp(item.unit_price_minor)} each &times; {item.quantity}</p>
                    <ProductPrice
                      priceMinor={item.unit_price_minor * item.quantity}
                      listPriceMinor={item.regular_unit_price_minor * item.quantity}
                      className="justify-end text-right"
                    />
                  </div>
                  {item.discount_name_snapshot && <p className="text-xs text-muted-foreground">{item.discount_name_snapshot}</p>}
                  {assigned.length > 0 && (
                    <ul aria-label="Assigned units" className="space-y-1 break-words text-xs text-muted-foreground">
                      {assigned.map((unit) => <li key={unit.id}>{formatOrderUnit(unit)}</li>)}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="space-y-2 text-sm">
        <h3 className="font-semibold">Fulfillment &amp; payment</h3>
        <DetailRow label="Contact number" value={order.contact_number} />
        <DetailRow label="Placed at" value={formatOrderTimestamp(order.created_at)} />
        {order.status === 'completed' && (
          <DetailRow label="Completed at" value={formatOrderTimestamp(order.completed_at ?? order.updated_at)} />
        )}
        {order.status === 'cancelled' && (
          <DetailRow label="Cancelled at" value={formatOrderTimestamp(order.cancelled_at ?? order.updated_at)} />
        )}
        {paymentClosed && (
          <DetailRow label="Payment" value={order.status === 'expired' ? 'Payment window expired' : 'Order cancelled'} />
        )}
        {order.fulfillment === 'pickup' ? (
          <DetailRow label="Pickup at" value={order.branch_name} />
        ) : (
          <DetailRow label="Delivery via" value={order.delivery_zone_name ?? 'Delivery'} />
        )}
        {order.delivery_gateway_name && <DetailRow label="Border gateway" value={order.delivery_gateway_name} />}
        {order.delivery_distance_km != null && <DetailRow label="Delivery distance"
          value={`${order.delivery_distance_km.toFixed(2)} km${order.delivery_distance_estimated ? ' (estimated)' : ' via non-expressway route'}`} />}
        {order.delivery_latitude != null && order.delivery_longitude != null &&
          <p className="flex justify-between gap-2 rounded-md bg-muted-foreground/5 p-2 text-muted-foreground">
            Delivery pin
            <a href={`https://www.google.com/maps/search/?api=1&query=${order.delivery_latitude},${order.delivery_longitude}`}
              target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-2">
              View pin on map
            </a>
          </p>}
        {order.fulfillment === 'delivery' && <DetailRow label="Delivery fee" value={formatPhp(order.delivery_fee_minor)} />}
        {order.address_line1 && (
          <DetailRow
            label="Address"
            value={[
              order.address_line1,
              order.barangay,
              order.city,
              order.province,
              order.postal_code,
            ].filter(Boolean).join(', ')}
          />
        )}
        <DetailRow
          label="Checkout method"
          value={order.pickup_card_payment_name ? `${order.pickup_card_payment_name} (store pickup)` : `${order.payment_method.replaceAll('_', ' ')}${
            order.payment_provider ? ` · ${order.payment_provider.replaceAll('_', ' ')}` : ''
          }`}
        />
        {order.paymentRecipientName && (
          <DetailRow label="Recipient" value={order.paymentRecipientName} />
        )}
        {order.payment_reference && (
          <DetailRow label="Reference" value={order.payment_reference} />
        )}
        <DetailRow label="Total" value={formatPhp(order.total_minor)} />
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
      </section>
    </div>
  );
}

function DetailRow({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <p className={`flex justify-between gap-2 rounded-md p-2 ${
      emphasis ? 'bg-primary/5 text-primary' : 'bg-muted-foreground/5 text-muted-foreground'
    }`}>
      {label}
      <span className={`text-right ${emphasis ? 'font-bold' : 'font-bold text-foreground'}`}>
        {value}
      </span>
    </p>
  );
}
