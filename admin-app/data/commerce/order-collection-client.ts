'use client';

import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/data/supabase/client';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';

export function useOrderRemainingCollection(staffId: string, orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...adminOrdersQueryKey, staffId, 'remaining-collection', orderId],
    enabled,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await createClient().rpc('order_remaining_collection_minor', { p_order_id: orderId });
      if (error || data == null) throw new Error('Could not load the remaining balance.');
      return data;
    },
  });
}
