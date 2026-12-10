'use server';

import { revalidatePath } from 'next/cache';
import { revalidateStorefrontCatalog } from '@/data/commerce/revalidate-storefront';
import { queueOrderStatusEmail } from '@/data/email/order-status-email';
import type { ActionResult } from '@/data/actions/auth';
import { orderFulfillmentFailure } from '@/data/commerce/order-fulfillment-error';
import { requirePermission } from '@/data/auth/guards';
import { PERMISSIONS } from '@/lib/permissions';
import { completeOrderWithPaymentSchema, orderFulfillmentSchema, orderHandoverRpcArgs } from '@/lib/validations/order-handover';

export async function completeCommerceOrderWithPaymentAction(
  payload: unknown,
): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = completeOrderWithPaymentSchema.safeParse(payload);
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return { success: false, error: fieldErrors.handover?.[0] ?? 'Review the payment details.', fieldErrors };
  }

  try {
    const { error } = await supabase.rpc('complete_commerce_order_with_payment', {
      p_order_id: parsed.data.orderId,
      p_amount_minor: parsed.data.amountMinor,
      p_payment_method: parsed.data.paymentMethod,
      p_payment_provider: parsed.data.paymentProvider,
      p_reference: parsed.data.reference,
      ...orderHandoverRpcArgs(parsed.data.handover),
    });
    if (error) return orderFulfillmentFailure(error, 'Could not complete the order. Review the order and payment details.');

    queueOrderStatusEmail(parsed.data.orderId, 'completed');
    revalidatePath('/admin/orders');
    revalidatePath('/admin/reports');
    revalidatePath('/admin/customer-releases');
    revalidatePath('/orders');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return orderFulfillmentFailure(error, 'Could not confirm completion. Check the order before trying again.');
  }
}

export async function markOrderFulfillmentAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = orderFulfillmentSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Review the order and dispatch details.' };
  const step = parsed.data;
  try {
    const { error } = await supabase.rpc('mark_order_fulfillment', {
      p_order_id: step.orderId,
      p_status: step.status,
      ...(step.status === 'out_for_delivery' ? {
        p_rider_name: step.riderName || null,
        p_tracking_ref: step.trackingRef || null,
      } : {}),
    });
    if (error) return orderFulfillmentFailure(error, 'Could not update fulfillment.');
    revalidatePath('/admin/orders');
    return { success: true, data: undefined };
  } catch (error) {
    return orderFulfillmentFailure(error, 'Could not update fulfillment. Check the order before trying again.');
  }
}
