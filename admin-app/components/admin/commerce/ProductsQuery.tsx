'use client';

import { useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { ProductManager } from '@/components/admin/commerce/ProductManager';
import { ProductsLoadingSkeleton } from '@/components/admin/commerce/ProductsLoadingSkeleton';
import { RealtimeStatus } from '@/components/realtime/RealtimeStatus';
import { useRealtimeChanges } from '@/components/realtime/useRealtimeChanges';
import { useDiscountRealtime } from '@/components/commerce/useDiscountRealtime';
import { useQueryClient } from '@tanstack/react-query';
import { adminDiscountQueryKey } from '@/data/commerce/discounts-client';
import { Button } from '@/components/ui/Button';
import {
  AdminProductsQueryError,
  useCommerceManagementQuery,
  useInvalidateAdminProductsQuery,
} from '@/data/commerce/admin-products-client';
import type { RealtimeTable } from '@/types/realtime';

const INVENTORY_REALTIME_TABLES: readonly RealtimeTable[] = [
  'products',
  'product_variants',
  'branch_inventory',
  'branches',
  'product_categories',
  'product_subcategories',
  'ebike_units',
  'inventory_movements',
  'branch_transfers',
  'branch_transfer_items',
  'branch_transfer_units',
];

export function ProductsQuery({
  userId,
  canManageProducts,
  canModerateProductReviews,
  isBranchScopedStaff,
  assignedBranchId,
}: {
  userId: string;
  canManageProducts: boolean;
  canModerateProductReviews: boolean;
  isBranchScopedStaff: boolean;
  assignedBranchId: string | null;
}) {
  const params = useSearchParams();
  const stockFilter = params.get("filter") === "out-of-stock";
  const stockSearch = params.get("tab") === "stock" ? params.get("q") ?? "" : "";
  const requestedBranch = params.get("branch");
  const openStock = stockFilter || params.get("tab") === "stock" || Boolean(requestedBranch);
  const query = useCommerceManagementQuery(
    userId,
    canManageProducts,
    isBranchScopedStaff,
    assignedBranchId
  );
  const queryClient = useQueryClient();
  const discountState = useDiscountRealtime(() => queryClient.invalidateQueries({ queryKey: adminDiscountQueryKey }));
  const invalidateProducts = useInvalidateAdminProductsQuery();
  const refreshProducts = useCallback(() => {
    void invalidateProducts();
  }, [invalidateProducts]);
  const stockState = useRealtimeChanges(
    `admin-products-${userId}`,
    INVENTORY_REALTIME_TABLES,
    refreshProducts
  );
  const realtimeState = stockState === 'disconnected' || discountState === 'disconnected'
    ? 'disconnected'
    : stockState === 'connected' && discountState === 'connected' ? 'connected' : 'connecting';

  if (!query.data && query.isPending) {
    return <ProductsLoadingSkeleton canManageProducts={canManageProducts} />;
  }

  if (!query.data) {
    const message = query.error instanceof AdminProductsQueryError
      ? query.error.message
      : 'Catalog and stock data could not be loaded.';
    return (
      <div className="space-y-3">
        <div className="flex justify-end">
          <RealtimeStatus state={realtimeState} />
        </div>
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
          role="alert"
        >
          {message}
        </p>
        <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <RealtimeStatus state={realtimeState} />
      </div>
      {query.isError && (
        <div className="space-y-2" role="alert">
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            {query.error instanceof AdminProductsQueryError
              ? query.error.message
              : 'Catalog and stock data could not be refreshed.'}
          </p>
          <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
            Try again
          </Button>
        </div>
      )}
      <ProductManager
        key={JSON.stringify([openStock, stockFilter, stockSearch, requestedBranch])}
        openStock={openStock}
        {...query.data}
        userId={userId}
        canManageProducts={canManageProducts}
        canModerateProductReviews={canModerateProductReviews}
        isBranchScopedStaff={isBranchScopedStaff}
        assignedBranchId={assignedBranchId}
      />
    </div>
  );
}
