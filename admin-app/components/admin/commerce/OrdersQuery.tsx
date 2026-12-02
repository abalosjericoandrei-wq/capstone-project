'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { OrderManager } from '@/components/admin/commerce/OrderManager';
import { OrdersFilters } from '@/components/admin/commerce/OrdersFilters';
import { OrdersLoadingSkeleton } from '@/components/admin/commerce/OrdersLoadingSkeleton';
import { OrdersPageHeader } from '@/components/admin/commerce/OrdersPageHeader';
import { Button } from '@/components/ui/Button';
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
  'order_invoices',
  'payment_recipients',
  'branches',
];
const MANAGER_REALTIME_TABLES: RealtimeTable[] = [
  ...ORDER_REALTIME_TABLES,
  'order_home_credit_details',
  'ebike_units',
];

function OrdersHeaderAction({
  canManage,
  realtimeState,
}: {
  canManage: boolean;
  realtimeState: ReturnType<typeof useRealtimeChanges>;
}) {
  return (
    <div className="space-y-6">
      <OrdersPageHeader connected={realtimeState === 'connected'} />
      {canManage && (
        <div className="flex justify-end">
        <Button type="button" asChild>
          <Link prefetch={true} href="/admin/orders/new">Create walk-in sale</Link>
        </Button>
        </div>

      )}
    </div>
  );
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
  const invalidateQuery = query.invalidate;
  const invalidateProducts = useInvalidateAdminProductsQuery();
  const invalidateOrders = useCallback(() => {
    void invalidateQuery();
  }, [invalidateQuery]);
  const realtimeState = useRealtimeChanges(
    `admin-orders-${userId}`,
    canManage ? MANAGER_REALTIME_TABLES : ORDER_REALTIME_TABLES,
    invalidateOrders
  );

  if (!query.data && query.isPending) {
    return (
      <div className="space-y-4">
        <OrdersHeaderAction canManage={canManage} realtimeState={realtimeState} />
        <OrdersFilters branches={[]} filters={filters} branchLocked={branchLocked} />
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
        <OrdersHeaderAction canManage={canManage} realtimeState={realtimeState} />
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
          {message}
        </p>
        <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-3">
        <OrdersHeaderAction canManage={canManage} realtimeState={realtimeState} />
      </div>
      {query.isError && (
        <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
          {query.error instanceof AdminOrdersQueryError
            ? query.error.message
            : 'Orders could not be refreshed. Please try again.'}
        </p>
      )}
      <OrderManager
        orders={query.data.orders}
        branches={query.data.branches}
        filters={filters}
        canManage={canManage}
        branchLocked={branchLocked}
        isUpdating={query.isPlaceholderData && query.isFetching}
        onDataChanged={() => {
          void query.invalidate();
          void invalidateProducts();
        }}
      />
    </>
  );
}
