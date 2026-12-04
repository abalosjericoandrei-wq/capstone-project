'use client';

import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/data/supabase/client';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';

export function useOrderCustomerContext(staffId: string, customerId: string | null, canMessage: boolean) {
  return useQuery({
    queryKey: [...adminOrdersQueryKey, staffId, 'customer-context', customerId, canMessage],
    enabled: Boolean(customerId),
    queryFn: async () => {
      if (!customerId) throw new Error('This order has no linked customer.');
      const supabase = createClient();
      const [orders, thread] = await Promise.all([
        supabase.from('orders').select('id', { count: 'exact', head: true })
          .eq('customer_id', customerId).eq('status', 'completed'),
        canMessage
          ? supabase.from('support_chat_threads').select('id').eq('customer_user_id', customerId)
            .eq('channel', 'web').maybeSingle()
          : null,
      ]);
      return {
        completedOrders: orders.error ? null : orders.count,
        threadId: thread?.data?.id ?? null,
      };
    },
  });
}
