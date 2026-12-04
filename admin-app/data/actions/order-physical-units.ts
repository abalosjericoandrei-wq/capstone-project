'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';
import { requirePermission } from '@/data/auth/guards';
import { listOrderPhysicalUnits } from '@/data/commerce/order-physical-units';
import { PERMISSIONS } from '@/lib/permissions';

const inputSchema = z.object({ orderId: z.string().uuid(), includeAvailable: z.boolean() });

export async function getOrderPhysicalUnitsAction(input: unknown) {
  const { supabase } = await requirePermission(PERMISSIONS.ordersRead, '/admin/orders');
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: 'Select a valid order.' };
  try {
    const { orderId, includeAvailable } = parsed.data;
    return { success: true as const, data: await listOrderPhysicalUnits(supabase, [orderId], includeAvailable) };
  } catch (error) {
    console.error('Could not load the order units.', error);
    return { success: false as const, error: 'Could not load order units. Please try again.' };
  }
}
const reassignmentSchema = z.object({
  orderId: z.string().uuid(),
  assignments: z.array(z.object({
    item_id: z.string().uuid(),
    previous_unit_id: z.string().uuid(),
    unit_id: z.string().uuid(),
  })).min(1).max(2970),
});

export async function reassignOrderPhysicalUnitsAction(input: unknown) {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = reassignmentSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: 'Select valid physical units for this order.' };
  try {
    const { orderId, assignments } = parsed.data;
    const { error } = await supabase.rpc('reassign_order_physical_units', {
      p_order_id: orderId, p_assignments: assignments,
    });
    if (error) return { success: false as const, error: toUserFriendlyError(error, 'Could not change the assigned units.') };
    revalidatePath('/admin/orders');
    revalidatePath('/admin/products');
    revalidatePath('/admin/customer-releases');
    return { success: true as const };
  } catch (error) {
    console.error('Could not change the assigned order units.', error);
    return { success: false as const, error: 'Could not change the assigned units. Refresh the order before retrying.' };
  }
}