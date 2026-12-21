import type { StaffOrder } from '@/data/commerce/admin-orders';
import type { OrderStatus } from '@/types/commerce-tables';

export const ORDER_PAGE_SIZE = 25;
export const MAX_ORDER_PAGE_SIZE = 50;

export type OrderPagination = {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

export const ORDER_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'for_pickup_delivery', label: 'For Pickup / Delivery' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'all', label: 'All' },
] as const;
export type OrderTab = (typeof ORDER_TABS)[number]['id'];
export type OrderCounts = Record<OrderTab, number>;
export const ORDER_VIEWS = ['pending', 'confirmed', 'for_pickup_delivery', 'completed', 'cancelled', 'all', 'today'] as const;
export type OrderView = (typeof ORDER_VIEWS)[number];

export const ORDER_VIEW_STATUSES: Record<OrderView, readonly OrderStatus[]> = {
  pending: ['awaiting_confirmation', 'awaiting_payment'],
  confirmed: ['confirmed'],
  for_pickup_delivery: ['confirmed'],
  completed: ['completed'],
  cancelled: ['cancelled', 'expired'],
  all: [],
  today: [],
};

export function getOrderView(filters: { view?: OrderView; status: OrderStatus | '' }): OrderView {
  if (filters.view) return filters.view;
  if (filters.status === 'confirmed' || filters.status === 'completed' || filters.status === 'cancelled') return filters.status;
  return filters.status === 'expired' ? 'cancelled' : 'pending';
}

type ConfirmationOrder = Pick<StaffOrder, 'status' | 'order_source' | 'payment_method' |
  'home_credit_downpayment_due_minor' | 'phone_verification_status'> & {
  documents: Pick<StaffOrder['documents'][number], 'kind' | 'verification_status' | 'reuploaded_at'>[];
  items: Pick<StaffOrder['items'][number], 'product_type'>[];
};

type ConfirmationUnits = { complete: boolean; isError: boolean };

export function getOrderNextStep(order: ConfirmationOrder, units?: ConfirmationUnits) {
  if (order.status !== 'awaiting_confirmation' && order.status !== 'awaiting_payment') return null;
  return getOrderConfirmationBlocker(order, units) ?? 'Ready to confirm';
}

export function getOrderConfirmationBlocker(order: ConfirmationOrder, units?: ConfirmationUnits) {
  const hasEbike = order.items.some(({ product_type }) => product_type === 'ebike');
  if (order.order_source === 'online') {
    const ids = order.documents.filter(({ kind }) => kind === 'identity');
    const proofs = order.documents.filter(({ kind }) => kind === 'payment_proof');
    const missingId = hasEbike && (!ids.length || ids.some(({ verification_status }) => verification_status !== 'approved'));
    const needsProof = order.payment_method === 'online' || order.home_credit_downpayment_due_minor > 0;
    const missingProof = needsProof && !proofs.some(({ verification_status }) => verification_status === 'approved');
    if (missingId || missingProof) {
      const pending = [
        ...(missingId ? ids : []),
        ...(missingProof ? proofs : []),
      ].filter(({ verification_status }) => verification_status === 'pending');
      if (pending.some(({ reuploaded_at }) => reuploaded_at)) return 'Re-uploaded \u00B7 Review';
      if (pending.some(({ kind }) => kind === 'identity')) return 'Review ID';
      if (pending.some(({ kind }) => kind === 'payment_proof')) return 'Review payment';
      return 'Waiting on customer';
    }
  }
  if (order.status === 'awaiting_payment') return 'Waiting on customer';
  if (order.phone_verification_status === 'manual_pending') return 'Verify phone';
  if (hasEbike) {
    if (units?.isError) return 'Retry loading physical units';
    if (!units?.complete) return 'Assign physical E-bike units';
  }
  return null;
}
