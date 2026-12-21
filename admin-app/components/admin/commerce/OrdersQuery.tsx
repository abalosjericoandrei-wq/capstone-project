'use client';

import { useCallback, useEffect } from 'react';
import Link from 'next/link';
import { OrderManager } from '@/components/admin/commerce/OrderManager';
import { OrdersFilters } from '@/components/admin/commerce/OrdersFilters';
import { OrdersLoadingSkeleton } from '@/components/admin/commerce/OrdersLoadingSkeleton';
import { OrdersPageHeader } from '@/components/admin/commerce/OrdersPageHeader';
import { Button } from '@/components/ui/Button';
import { AdminPagination } from '@/components/admin/AdminPagination';
import {
  AdminOrdersQueryError,
  useCommerceOrdersQuery,
} from '@/data/commerce/admin-orders-client';
import { useInvalidateAdminProductsQuery } from '@/data/commerce/admin-products-client';
import type { OrderFilters } from '@/lib/validations/order-filters';
import type { RealtimeTable } from '@/types/realtime';
import { useRealtimeChanges } from '@/components/realtime/useRealtimeChanges';

const ORDER_REALTIME_TABLES: RealtimeTable[] = [
  'orders',
  'order_items',
  'order_documents',
  'branches',
];
function navigateOrderPage(page: number, replace = false) {
  const url = new URL(window.location.href);
  if (page > 1) url.searchParams.set('page', String(page));
  else url.searchParams.delete('page');
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
}

export function OrdersQuery({
  filters,
  canManage,
  userId,
  branchLocked,
}: {
  filters: OrderFilters;
  canManage: boolean;
  userId: string;
  branchLocked: boolean;
}) {
  const query = useCommerceOrdersQuery(userId, canManage, filters);
  const loadedPage = query.data?.pagination.page;
  useEffect(() => {
    if (!query.isPlaceholderData && loadedPage !== undefined && loadedPage !== filters.page) {
      navigateOrderPage(loadedPage, true);
    }
  }, [filters.page, loadedPage, query.isPlaceholderData]);

  const invalidateQuery = query.invalidate;
  const invalidateProducts = useInvalidateAdminProductsQuery();
  const invalidateOrders = useCallback(() => invalidateQuery(), [invalidateQuery]);
  const realtimeState = useRealtimeChanges(
    `admin-orders-${userId}`,
    ORDER_REALTIME_TABLES,
    invalidateOrders
  );

  const createWalkIn = canManage && (
    <Button type="button" className="h-10 shrink-0" asChild>
      <Link prefetch={false} href="/admin/orders/new">Create walk-in sale</Link>
    </Button>
  );
  const header = <OrdersPageHeader connected={realtimeState === 'connected'} action={createWalkIn} />;
  const orderFilters = <OrdersFilters branches={query.data?.branches ?? []}
    counts={query.data?.counts} filters={filters} branchLocked={branchLocked} />;

  if (!query.data && query.isPending) {
    return (
      <div className="space-y-4">
        {header}
        {orderFilters}
        <OrdersLoadingSkeleton />
      </div>
    );
  }

  if (!query.data) {
    const message = query.error instanceof AdminOrdersQueryError
      ? query.error.message
      : 'Orders could not be loaded. Please try again later.';
    return (
      <div className="space-y-3">
        {header}
        {orderFilters}
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
          {message}
        </p>
        <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
          Try again
        </Button>
      </div>
    );
  }

  const { page, pageSize, totalCount, totalPages } = query.data.pagination;
  const updating = query.isPlaceholderData && query.isFetching;
  const pagingDisabled = query.isPlaceholderData || page !== filters.page;

  return (
    <div className="space-y-4">
      {header}
      {orderFilters}
      <section aria-label="Order results" className="min-w-0 rounded-xl border bg-card">
        {query.isError && (
          <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            {query.error instanceof AdminOrdersQueryError
              ? query.error.message
              : 'Orders could not be refreshed. Please try again.'}
          </p>
        )}
        <OrderManager
          orders={query.data.orders}
          filters={filters}
          canManage={canManage}
          branchLocked={branchLocked}
          isUpdating={updating}
          onDataChanged={() => {
            void query.invalidate();
            void invalidateProducts();
          }}
        />
        {totalCount > 0 ? (
          <div className="px-3 pb-3">
            <AdminPagination label="Orders pagination" page={page} totalPages={totalPages}
            disabled={pagingDisabled} onPage={navigateOrderPage}>
            <p className="text-sm text-muted-foreground">
              Showing {(page - 1) * pageSize + 1}{'\u2013'}{Math.min(page * pageSize, totalCount)} of {totalCount} {totalCount === 1 ? 'order' : 'orders'}
            </p>
          </AdminPagination>
          </div>
        ) : <p className="border-t px-3 py-3 text-sm text-muted-foreground">0 orders</p>}
      </section>
    </div>
  );
}
