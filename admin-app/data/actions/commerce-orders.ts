'use server';

import type { OrderCounts, OrderPagination } from '@/lib/order-queue';
import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { z } from 'zod';
import { getCommerceOrderDetails, getCommerceOrders } from '@/data/commerce/admin-orders';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { orderFiltersSchema } from '@/lib/validations/order-filters';
import type {
  OrderBranchOption,
  StaffOrder,
  StaffOrderSummary,
} from '@/data/commerce/admin-orders';

export async function getCommerceOrdersAction(
  payload: unknown
): Promise<ActionResult<{ orders: StaffOrderSummary[]; branches: OrderBranchOption[]; counts: OrderCounts; pagination: OrderPagination }>> {
  const parsedFilters = orderFiltersSchema.safeParse(payload);
  if (!parsedFilters.success) {
    return { success: false, error: 'Order filters are invalid.' };
  }

  const { supabase, profile } = await requirePermission(
    PERMISSIONS.ordersRead,
    '/admin/orders'
  );
  const isBranchScopedStaff =
    profile.scope === 'staff' && !profile.is_full_access;
  const branchScope = isBranchScopedStaff ? profile.branch_id : null;
  if (isBranchScopedStaff && !branchScope) {
    return {
      success: false,
      error: 'No branch is assigned to your account. Contact an administrator to access orders.',
    };
  }

  const result = await getCommerceOrders(
    supabase,
    parsedFilters.data,
    branchScope
  );
  if (result.error || !result.data || !result.counts || !result.pagination) {
    return {
      success: false,
      error: result.error ?? 'Order data is unavailable.',
    };
  }

  return {
    success: true,
    data: { orders: result.data, branches: result.branches, counts: result.counts, pagination: result.pagination },
  };
}

export async function getCommerceOrderDetailsAction(payload: unknown): Promise<ActionResult<StaffOrder>> {
  const orderId = z.uuid().safeParse(payload);
  if (!orderId.success) return { success: false, error: 'Invalid order.' };
  const { supabase, profile } = await requirePermission(PERMISSIONS.ordersRead, '/admin/orders');
  const isBranchScopedStaff = profile.scope === 'staff' && !profile.is_full_access;
  const branchScope = isBranchScopedStaff ? profile.branch_id : null;
  if (isBranchScopedStaff && !branchScope) return { success: false, error: 'No branch is assigned to your account.' };
  try {
    const order = await getCommerceOrderDetails(supabase, orderId.data, hasPermission(profile, PERMISSIONS.ordersManage), branchScope);
    if (order) return { success: true, data: order };
  } catch (error) {
    console.error('Could not load order details.', error);
  }
  return { success: false, error: 'Order details are unavailable.' };
}
