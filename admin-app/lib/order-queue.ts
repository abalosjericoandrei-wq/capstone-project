import type { StaffOrder } from '@/data/commerce/admin-orders';
import type { OrderStatus } from '@/types/commerce-tables';

export const ORDER_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;
export type OrderTab = (typeof ORDER_TABS)[number]['id'];
export type OrderCounts = Record<OrderTab, number>;
export const ORDER_VIEWS = ['pending', 'in_progress', 'confirmed', 'completed', 'cancelled', 'history', 'today'] as const;
export type OrderView = (typeof ORDER_VIEWS)[number];

export const ORDER_VIEW_STATUSES: Record<OrderView, readonly OrderStatus[]> = {
  pending: ['awaiting_confirmation', 'awaiting_payment'],
  in_progress: ['awaiting_confirmation', 'awaiting_payment'],
  confirmed: ['confirmed'],
  completed: ['completed'],
  cancelled: ['cancelled', 'expired'],
  history: [],
  today: [],
};

export function getOrderView(filters: { view?: OrderView; status: OrderStatus | '' }): OrderView {
  if (filters.view) return filters.view;
  if (filters.status === 'confirmed' || filters.status === 'completed' || filters.status === 'cancelled') return filters.status;
  return filters.status === 'expired' ? 'cancelled' : 'pending';
}

export function getOrderTab(order: Pick<StaffOrder, 'status' | 'processing_started_at'>): OrderTab {
  if (order.status === 'awaiting_payment' || order.status === 'awaiting_confirmation') {
    return order.processing_started_at ? 'in_progress' : 'pending';
  }
  return order.status === 'expired' ? 'cancelled' : order.status;
}

export function getOrderNextStep(order: Pick<StaffOrder, 'status' | 'processing_started_at' | 'phone_verification_status' | 'documents'>) {
  if (getOrderTab(order) !== 'in_progress') return null;
  if (order.documents.some((document) => document.verification_status === 'pending' && document.reuploaded_at)) return 'Re-uploaded · Review';
  if (order.documents.some((document) => document.verification_status === 'rejected')) return 'Waiting on customer';
  if (order.documents.some((document) => document.kind === 'payment_proof' && document.verification_status === 'pending')) return 'Review payment';
  if (order.documents.some((document) => document.kind === 'identity' && document.verification_status === 'pending')) return 'Review ID';
  if (order.status === 'awaiting_payment') return 'Waiting on customer';
  if (order.phone_verification_status === 'manual_pending') return 'Verify phone';
  return 'Ready to confirm';
}
