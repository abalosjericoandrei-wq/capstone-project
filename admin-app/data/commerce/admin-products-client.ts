'use client';

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCommerceCatalogDataAction, getCommerceStockDataAction } from '@/data/actions/commerce-management';
import {
  cartVariantsQueryKey,
  storefrontCatalogQueryKey,
} from '@/data/commerce/catalog-query-keys';

export const adminProductsQueryKey = ['commerce', 'admin-products'] as const;

export const adminProductCatalogQueryKey = [...adminProductsQueryKey, 'catalog'] as const;
export const adminProductStockQueryKey = [...adminProductsQueryKey, 'stock'] as const;

export class AdminProductsQueryError extends Error {}

export function useCommerceCatalogQuery(
  userId: string,
  canManageProducts: boolean,
  isBranchScopedStaff: boolean,
  assignedBranchId: string | null
) {
  return useQuery({
    queryKey: [
      ...adminProductCatalogQueryKey,
      userId,
      canManageProducts,
      isBranchScopedStaff,
      assignedBranchId,
    ],
    queryFn: async () => {
      const result = await getCommerceCatalogDataAction();
      if (!result.success) throw new AdminProductsQueryError(result.error);
      return result.data;
    },
    retry: false,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  });
}

export function useCommerceStockQuery(userId: string, assignedBranchId: string | null) {
  return useQuery({
    queryKey: [...adminProductStockQueryKey, userId, assignedBranchId],
    queryFn: async () => {
      const result = await getCommerceStockDataAction();
      if (!result.success) throw new AdminProductsQueryError(result.error);
      return result.data;
    },
    retry: false,
    staleTime: 30_000,
  });
}

export function useInvalidateAdminProductsQuery() {
  const queryClient = useQueryClient();
  return useCallback(
    async (scope: 'inventory' | 'admin' = 'inventory') => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminProductsQueryKey }),
        ...(scope === 'inventory' ? [
          queryClient.invalidateQueries({ queryKey: storefrontCatalogQueryKey }),
          queryClient.invalidateQueries({ queryKey: cartVariantsQueryKey }),
          queryClient.invalidateQueries({ queryKey: ['commerce', 'walk-in-catalog'] }),
        ] : []),
      ]);
    },
    [queryClient]
  );
}
