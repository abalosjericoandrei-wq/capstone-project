'use client';

import { z } from 'zod';
import type { ActionResult } from '@/data/actions/auth';
import { createClient } from '@/data/supabase/client';
import { needsAuthenticatorVerification } from '@/data/auth/mfa';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';
import { saveProductDiscountSchema, productDiscountRowsSchema, discountQuoteRowsSchema, discountPreviewSchema } from '@/lib/validations/product-discount';

export const adminDiscountQueryKey = ['commerce', 'admin-discounts'] as const;
export const storefrontCouponQueryKey = ['storefront', 'coupon-quote'] as const;

export async function readAdminDiscounts() {
  const { data, error } = await createClient().rpc('admin_product_discounts');
  if (error) throw error;
  return productDiscountRowsSchema.parse(data);
}

const storefrontQuoteSchema = z.object({
  rows: discountQuoteRowsSchema,
  expiresInMs: z.number().finite().nullable(),
});

export async function readStorefrontCoupon(code: string, items: { variantId: string; quantity: number }[], signal?: AbortSignal) {
  const parsed = discountPreviewSchema.safeParse({ channel: 'storefront', couponCode: code, items });
  if (!parsed.success) throw new Error('Enter a valid coupon code and cart.');
  const request = createClient().rpc('preview_storefront_coupon', {
    p_coupon_code: parsed.data.couponCode,
    p_items: parsed.data.items.map(({ variantId, quantity }) => ({ variant_id: variantId, quantity })),
  });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw new Error(toUserFriendlyError(error, 'The coupon could not be checked. Try again.'));
  const quote = storefrontQuoteSchema.safeParse(data);
  if (!quote.success || quote.data.rows.length !== items.length) throw new Error('The coupon could not be checked. Try again.');
  if (!quote.data.rows.some(row => row.discount_code === code)) throw new Error('This coupon does not apply to the items in your order.');
  return { rows: quote.data.rows, expiresAt: quote.data.expiresInMs === null ? null : Date.now() + quote.data.expiresInMs };
}

export async function saveProductDiscount(payload: unknown): Promise<ActionResult> {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || await needsAuthenticatorVerification(supabase.auth, user)) {
    return { success: false, error: 'Sign in again before saving a discount.' };
  }
  const parsed = saveProductDiscountSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Review the discount details and targets.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const discount = parsed.data;
  try {
    const { error } = await supabase.rpc('save_product_discount', {
      p_discount_id: discount.id,
      p_name: discount.name,
      p_discount_type: discount.discountType,
      p_value: discount.value,
      p_coupon_code: discount.couponCode,
      p_starts_at: discount.startsAt,
      p_ends_at: discount.endsAt,
      p_max_redemptions: discount.maxRedemptions,
      p_active: discount.active,
      p_targets: discount.targets.map((target) => ({
        product_variant_id: target.productVariantId,
        product_category_id: target.productCategoryId,
      })),
    });
    if (error) {
      console.error('Could not save product discount.', error);
      return {
        success: false,
        error: toUserFriendlyError(error, 'Could not save this discount. Please try again.'),
      };
    }

    return { success: true, data: undefined };
  } catch (error) {
    console.error('Could not save product discount.', error);
    return { success: false, error: 'Could not save this discount. Please try again.' };
  }
}

