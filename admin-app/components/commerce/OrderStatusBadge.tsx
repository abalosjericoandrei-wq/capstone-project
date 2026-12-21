import type { OrderFulfillmentStatus, OrderStatus } from '@/types/commerce-tables';

type BadgeStatus = OrderStatus | Extract<OrderFulfillmentStatus, 'ready_for_pickup' | 'out_for_delivery'>;

const ORDER_STATUS_COLORS: Record<BadgeStatus, string> = {
  awaiting_payment:
    'bg-yellow-100 text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-200',
  awaiting_confirmation:
    'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  confirmed: 'bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200',
  ready_for_pickup: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200',
  out_for_delivery: 'bg-violet-100 text-violet-900 dark:bg-violet-900/30 dark:text-violet-200',
  cancelled: 'bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-200',
  expired: 'bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-200',
  completed:
    'bg-success/15 text-foreground',
};

function isOrderStatus(status: string): status is BadgeStatus {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_COLORS, status);
}

export function OrderStatusBadge({ status, label, compact = false }: { status: string; label?: string; compact?: boolean }) {
  const statusLabel = label ?? (status === 'ready_for_pickup' ? 'Ready for Pickup'
    : status === 'out_for_delivery' ? 'Out for Delivery' : undefined);
  const colorClass = isOrderStatus(status)
    ? ORDER_STATUS_COLORS[status]
    : 'bg-secondary text-secondary-foreground';

  return (
    <span className={`${compact ? "inline-block rounded-md px-2 py-1" : "rounded-full px-3 py-1"} text-xs font-medium ${statusLabel ? '' : 'capitalize'} ${colorClass}`}>
      {statusLabel ?? status.replaceAll('_', ' ')}
    </span>
  );
}
