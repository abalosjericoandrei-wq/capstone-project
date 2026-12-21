'use server';

import { z } from 'zod';
import { requirePermission } from '@/data/auth/guards';
import { PERMISSIONS } from '@/lib/permissions';
import { orderItemCostRowsSchema, saveOrderItemCostsSchema } from '@/lib/validations/order-item-costs';

export async function getOrderItemCostsAction(orderId: string) {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/reports');
  if (!z.string().uuid().safeParse(orderId).success) return { success: false } as const;

  const { data, error } = await supabase.rpc('get_completed_order_item_costs', { p_order_id: orderId });
  const costs = orderItemCostRowsSchema.safeParse(data);
  if (error || !costs.success) return { success: false } as const;
  return { success: true, data: costs.data } as const;
}

export async function saveOrderItemCostsAction(payload: unknown) {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/reports');
  const validated = saveOrderItemCostsSchema.safeParse(payload);
  if (!validated.success) {
    return { success: false, error: 'Enter valid costs and explicitly confirm any zero costs.' } as const;
  }

  const { orderId, items, confirmZero } = validated.data;
  const { error } = await supabase.rpc('record_missing_order_item_costs', {
    p_order_id: orderId,
    p_items: items,
    p_confirm_zero: confirmZero,
  });
  if (error) {
    if (error.code === '42501' || error.code === 'P0001') {
      return { success: false, error: error.message } as const;
    }
    console.error('Could not save historical order costs.', error);
    return { success: false, error: 'Could not save order costs. Try again.' } as const;
  }
  return { success: true } as const;
}
