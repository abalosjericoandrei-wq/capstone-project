'use client';

import { useRealtimeChanges } from '@/components/realtime/useRealtimeChanges';
import type { RealtimeTable } from '@/types/realtime';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCommerceOrderDetailsAction, getCommerceOrdersAction } from '@/data/actions/commerce-orders';
import { customerOrdersQueryKey } from '@/data/commerce/customer-query-keys';
import type { OrderFilters } from '@/lib/validations/order-filters';

export const adminOrdersQueryKey = ['commerce', 'admin-orders'] as const;

export class AdminOrdersQueryError extends Error {}

export function useCommerceOrdersQuery(
  userId: string,
  canManage: boolean,
  filters: OrderFilters
) {
  const { branch_id, is_full_access } = useAdminProfile();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...adminOrdersQueryKey, userId, branch_id, is_full_access, canManage, filters],
    queryFn: async () => {
      const result = await getCommerceOrdersAction(filters);
      if (!result.success) throw new AdminOrdersQueryError(result.error);
      return result.data;
    },
    retry: false,
    staleTime: 15_000,
    gcTime: 30 * 60_000,
    placeholderData: (previousData) => previousData,
  });
  const invalidate = useCallback(
    async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: [...adminOrdersQueryKey, userId],
        }, { cancelRefetch: false }),
        queryClient.invalidateQueries({ queryKey: customerOrdersQueryKey }),
      ]);
    },
    [queryClient, userId]
  );

  return { ...query, invalidate };
}

const detailTables: readonly RealtimeTable[] = ['order_invoices', 'order_certificates', 'payment_recipients', 'order_home_credit_details', 'ebike_units'];
const noTables: readonly RealtimeTable[] = [];

export function useCommerceOrderDetailsQuery(orderId: string | null, canManage: boolean) {
  const { id, branch_id, is_full_access } = useAdminProfile();
  const client = useQueryClient();
  useRealtimeChanges('admin-order-details-' + id, orderId ? detailTables : noTables, (table) =>
    client.invalidateQueries({
      queryKey: [...adminOrdersQueryKey, id],
      predicate: ({ queryKey }) => {
        const resource = queryKey[3];
        return resource === 'details' || (resource === 'physical-units' && (!table || table === 'ebike_units'));
      },
    }, { cancelRefetch: false }),
  );
  return useQuery({
    queryKey: [...adminOrdersQueryKey, id, 'details', branch_id, is_full_access, canManage, orderId],
    enabled: Boolean(orderId),
    queryFn: async () => {
      const result = await getCommerceOrderDetailsAction(orderId);
      if (!result.success) throw new AdminOrdersQueryError(result.error);
      return result.data;
    },
    retry: false,
    staleTime: 15_000,
  });
}
