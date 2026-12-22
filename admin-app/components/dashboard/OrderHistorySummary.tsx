import type { CustomerOrder } from '@/data/commerce/customer-orders';
import { formatPhp } from '@/lib/commerce';
import { paymentMethodLabel } from '@/lib/reports/order-sales-format';

function paymentRows(order: CustomerOrder) {
  const method = order.pickup_card_payment_name
    ? order.pickup_card_payment_name + ' (store pickup)'
    : paymentMethodLabel(order.payment_method, order.payment_provider);
  const rows: [string, string][] = [['Payment method', method]];
  const closed = order.status === 'expired' || order.status === 'cancelled';
  const credit = order.payment_method === 'home_credit';
  const payments = order.payments;
  const online = credit ? order.home_credit_downpayment_due_minor : order.online_due_minor;
  const reservation = order.reservation_due_minor;
  const completed = order.status === 'completed';
  const verified = online > 0 && (payments?.verifiedOnline ?? 0) >= online;
  const originalStore = order.balance_due_minor + (order.payment_method === 'online' ? 0 : reservation);
  // Checkout amounts describe the original split, not a running balance.
  if (reservation > 0 && reservation !== online) rows.push(['Reservation', formatPhp(reservation)]);
  if (online > 0 && !order.pickup_card_payment_name) {
    const label = credit ? 'Home Credit downpayment' : reservation === online ? 'Online reservation' : 'Online payment';
    const suffix = verified ? ' paid' : order.approvedPaymentProof ? ' (proof approved)'
      : order.status === 'awaiting_payment' ? ' required' : ' at checkout';
    rows.push([label + suffix, formatPhp(online)]);
  }
  if (payments?.downpayment && payments.downpayment !== online && payments.downpayment !== payments.collected) {
    rows.push(['Downpayment paid', formatPhp(payments.downpayment)]);
  }
  if (payments?.collected && !(verified && payments.collected === online)) {
    const onlyDeposit = payments.downpayment === payments.collected;
    rows.push([onlyDeposit ? 'Downpayment paid' : 'Payments received', formatPhp(payments.collected)]);
  }
  if (payments?.refunded) rows.push(['Refund recorded', formatPhp(payments.refunded)]);
  if (closed) {
    rows.push(['Payment status', 'No longer payable']);
  } else if (payments?.financed) {
    rows.push(['Financed by Home Credit', formatPhp(payments.financed)]);
  } else if (payments && !payments.refunded) {
    const remaining = Math.max(0, order.total_minor - payments.collected);
    if (remaining > 0) rows.push(['Remaining balance', formatPhp(remaining)]);
  } else if (!payments && completed) {
    if (online > 0 && originalStore > 0 && !credit) {
      rows.push(['Store amount at checkout', formatPhp(originalStore)]);
    }
    rows.push(['Settlement', 'Details unavailable']);
  } else if (!payments && !credit && originalStore > 0) {
    rows.push([order.fulfillment === 'pickup' ? 'At pickup' : 'On delivery', formatPhp(originalStore)]);
  }
  return rows;
}

export function OrderHistorySummary({ order }: { order: CustomerOrder }) {
  const pickup = order.fulfillment === 'pickup';
  const destination = [order.city, order.province].filter(Boolean).join(', ') || order.delivery_zone_name;

  const fulfillment: [string, string][] = [['Fulfillment', pickup ? 'Store pickup' : 'Delivery']];
  if (pickup) fulfillment.push(['Branch', order.branch_name]);
  else if (destination) fulfillment.push(['Destination', destination]);
  fulfillment.push(...adjustments(order));
  return (
    <div className="grid gap-2 text-sm sm:grid-cols-2 sm:gap-6 lg:gap-12">
      <SummaryRows rows={fulfillment} />
      <SummaryRows rows={paymentRows(order)} />
    </div>
  );
}

function adjustments(order: CustomerOrder) {
  const fulfillment: [string, string][] = [];
  if (order.delivery_fee_minor > 0) fulfillment.push(['Delivery fee', formatPhp(order.delivery_fee_minor)]);
  if (order.discount_total_minor > 0) {
    const code = order.applied_coupon_code;
    fulfillment.push([code ? 'Discount (' + code + ')' : 'Discount', '−' + formatPhp(order.discount_total_minor)]);
  }
  return fulfillment;
}

function SummaryRows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="space-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function OrderPaymentSummary({ order }: { order: CustomerOrder }) {
  const subtotal = order.total_minor - order.delivery_fee_minor + order.discount_total_minor;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm sm:p-5">
      <h2 className="text-base font-semibold">Payment summary</h2>
      <SummaryRows rows={[['Subtotal', formatPhp(subtotal)], ...adjustments(order)]} />
      <p className="flex flex-wrap items-baseline justify-between gap-2 border-y py-3 font-semibold">
        Order total <span className="text-xl tabular-nums">{formatPhp(order.total_minor)}</span>
      </p>
      <SummaryRows rows={paymentRows(order)} />
    </section>
  );
}
