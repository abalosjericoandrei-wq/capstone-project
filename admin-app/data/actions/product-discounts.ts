'use server';

import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';
import { PERMISSIONS } from '@/lib/permissions';
import {
  discountPreviewSchema,
  discountQuoteRowsSchema,
} from '@/lib/validations/product-discount';
import type { DiscountQuoteRow } from '@/lib/validations/product-discount';

export async function previewProductDiscountAction(
  payload: unknown,
): Promise<ActionResult<DiscountQuoteRow[]>> {
  const parsed = discountPreviewSchema.safeParse(payload);
  if (!parsed.success || parsed.data.channel !== 'walk_in') {
    return { success: false, error: 'Enter a valid coupon code and cart.' };
  }
  const input = parsed.data;
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders/new');

  try {
    const { data, error } = await supabase.rpc('preview_product_discount_cart', {
      p_items: input.items.map(({ variantId, quantity }) => ({
        variant_id: variantId,
        quantity,
      })),
      p_coupon_code: input.couponCode,
      p_channel: input.channel,
      p_phone: input.phone,
    });
    if (error) {
      return { success: false, error: toUserFriendlyError(error, 'The coupon could not be checked. Try again.') };
    }
    const rows = discountQuoteRowsSchema.safeParse(data);
    if (!rows.success || rows.data.length !== input.items.length) {
      console.error('Coupon preview response failed validation.');
      return { success: false, error: 'The coupon could not be checked. Try again.' };
    }
    return { success: true, data: rows.data };
  } catch (error) {
    console.error('Could not preview product discount.', error);
    return { success: false, error: 'The coupon could not be checked. Try again.' };
  }
}
