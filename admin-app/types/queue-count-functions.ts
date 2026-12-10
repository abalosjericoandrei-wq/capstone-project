import type { OrderCounts } from '@/lib/order-queue';

export type QueueCountFunctions = {
  admin_order_queue_counts: {
    Args: { p_branch_id: string | null; p_search: string; p_start: string | null; p_end: string | null };
    Returns: OrderCounts;
  };
  admin_appointment_queue_counts: {
    Args: { p_branch_id: string | null; p_search: string; p_date: string | null };
    Returns: Record<string, number>;
  };
};
