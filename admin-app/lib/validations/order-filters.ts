import { z } from 'zod';
import { getOrderView, MAX_ORDER_PAGE_SIZE, ORDER_PAGE_SIZE, ORDER_VIEWS, ORDER_VIEW_STATUSES } from '@/lib/order-queue';
import type { OrderStatus } from '@/types/commerce-tables';

export const ORDER_FILTER_STATUSES = [
  'awaiting_payment',
  'awaiting_confirmation',
  'confirmed',
  'cancelled',
  'expired',
  'completed',
] as const satisfies readonly OrderStatus[];

const orderPage = z.preprocess(
  (value) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  z.number().int().min(1).max(Math.floor(Number.MAX_SAFE_INTEGER / MAX_ORDER_PAGE_SIZE)).catch(1),
);

export const orderFiltersSchema = z
  .object({
    view: z.preprocess((view) => {
      if (view === 'attention' || view === 'in_progress') return 'pending';
      if (view === 'upcoming') return 'confirmed';
      if (view === 'history' || view === 'closed') return 'all';
      return view;
    }, z.enum(ORDER_VIEWS).optional().catch(undefined)),
    q: z.string().trim().max(100).catch(''),
    status: z
      .union([z.enum(ORDER_FILTER_STATUSES), z.literal('')])
      .catch(''),
    branch: z.string().uuid().catch(''),
    startDate: z.iso.date().optional().catch(undefined),
    endDate: z.iso.date().optional().catch(undefined),
    page: orderPage,
    pageSize: z.number().int().min(1).max(MAX_ORDER_PAGE_SIZE).catch(ORDER_PAGE_SIZE),
  })
  .strict()
  .transform((filters) => {
    const view = getOrderView(filters);
    const statuses = ORDER_VIEW_STATUSES[view];
    const status = view !== 'all' && (statuses.length === 0 || (statuses.length > 1 && filters.status && statuses.includes(filters.status)))
      ? filters.status
      : '';
    return { ...filters, view, status };
  });

export type OrderFilters = z.infer<typeof orderFiltersSchema>;
