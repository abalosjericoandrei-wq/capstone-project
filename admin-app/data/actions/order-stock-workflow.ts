'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { commerceActionFailure as failure } from '@/data/commerce/action-failure';
import { revalidateStorefrontCatalog } from '@/data/commerce/revalidate-storefront';
import { PERMISSIONS } from '@/lib/permissions';

const orderSchema = z.object({ orderId: z.string().uuid() });
const transferSchema = orderSchema.extend({
  targetBranchId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

function revalidateOrder(orderId: string) {
  revalidatePath('/admin/orders');
  revalidatePath('/admin/audit-logs');
  revalidatePath('/orders');
  revalidatePath('/orders/' + orderId);
}

export async function releaseOrderReservationAction(payload: unknown): Promise<ActionResult> {
  const parsed = orderSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Select a valid order.' };
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const { orderId } = parsed.data;

  try {
    const { error } = await supabase.rpc('release_order_reservation', { p_order_id: orderId });
    if (error) return failure(error, 'Could not release reserved stock.');
    revalidateOrder(orderId);
    revalidatePath('/admin/products');
    revalidatePath('/admin/inventory');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not release reserved stock.');
  }
}

export async function transferOrderBranchAction(payload: unknown): Promise<ActionResult> {
  const parsed = transferSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Choose a valid destination branch and use at most 500 characters for the reason.' };
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const { orderId, targetBranchId, reason } = parsed.data;

  try {
    const { error } = await supabase.rpc('transfer_order_branch', {
      p_order_id: orderId, p_target_branch_id: targetBranchId, p_reason: reason || undefined,
    });
    if (error) return failure(error, 'Could not transfer this order.');
    revalidateOrder(orderId);
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not transfer this order.');
  }
}

export async function listOrderTransferBranchesAction(orderId: string): Promise<ActionResult<{ id: string; name: string }[]>> {
  const parsed = orderSchema.safeParse({ orderId });
  if (!parsed.success) return { success: false, error: 'Select a valid order.' };
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  try {
    const { data, error } = await supabase.rpc('list_order_transfer_branches', { p_order_id: parsed.data.orderId });
    if (error) throw error;
    return { success: true, data };
  } catch (error) {
    console.error('Could not load destination branches.', error);
    return { success: false, error: 'Could not load destination branches.' };
  }
}