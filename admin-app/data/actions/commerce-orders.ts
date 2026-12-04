'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { OrderCounts } from '@/lib/order-queue';
import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { getCommerceOrders } from '@/data/commerce/admin-orders';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { orderFiltersSchema } from '@/lib/validations/order-filters';
import type {
  OrderBranchOption,
  StaffOrder,
} from '@/data/commerce/admin-orders';

export async function getCommerceOrdersAction(
  payload: unknown
): Promise<ActionResult<{ orders: StaffOrder[]; branches: OrderBranchOption[]; counts: OrderCounts }>> {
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
    hasPermission(profile, PERMISSIONS.ordersManage),
    branchScope
  );
  if (result.error || !result.data || !result.counts) {
    return {
      success: false,
      error: result.error ?? 'Order data is unavailable.',
    };
  }

  return {
    success: true,
    data: { orders: result.data, branches: result.branches, counts: result.counts },
  };
}

export async function startOrderProcessingAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = z.object({ orderId: z.uuid() }).safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Select a valid order.' };
  const { error } = await supabase.rpc('start_order_processing', { p_order_id: parsed.data.orderId });
  if (error) return { success: false, error: error.code === 'P0001' ? error.message : 'Could not start processing this order.' };
  revalidatePath('/admin/orders');
  return { success: true, data: undefined };
}
