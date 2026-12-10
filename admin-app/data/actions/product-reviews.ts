'use server';

import { revalidatePath } from 'next/cache';
import { revalidateStorefrontCatalog } from '@/data/commerce/revalidate-storefront';
import type { ActionResult } from '@/data/actions/auth';
import { getAuthContext } from '@/data/auth/guards';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import {
  adminProductReviewRowsSchema,
  adminProductReviewPageSchema,
  moderateProductReviewSchema,
} from '@/lib/validations/product-review';
import type {
  AdminProductReview,
} from '@/lib/validations/product-review';

export async function getAdminProductReviewsAction(
  payload: unknown
): Promise<
  ActionResult<AdminProductReview[]>
> {
  const parsed = adminProductReviewPageSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Choose a valid review page.' };
  const context = await getAuthContext();
  if (!context || !hasPermission(context.profile, PERMISSIONS.productReviewsModerate)) {
    return { success: false, error: 'You do not have permission to moderate reviews.' };
  }
  try {
    const { data, error } = await context.supabase.rpc('admin_product_reviews', {
      p_status: parsed.data.status,
      p_limit: parsed.data.limit,
      p_offset: parsed.data.offset,
    });
    if (error) throw error;
    const reviews = adminProductReviewRowsSchema.safeParse(data);
    if (!reviews.success) throw new Error('Admin product reviews response failed validation.');
    return { success: true, data: reviews.data };
  } catch (error) {
    console.error('Could not load product reviews for moderation.', error);
    return { success: false, error: 'Reviews could not be loaded.' };
  }
}

export async function moderateProductReviewAction(
  payload: unknown
): Promise<ActionResult> {
  const parsed = moderateProductReviewSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Choose a valid review decision.' };
  const context = await getAuthContext();
  if (!context || !hasPermission(context.profile, PERMISSIONS.productReviewsModerate)) {
    return { success: false, error: 'You do not have permission to moderate reviews.' };
  }

  try {
    const { error } = await context.supabase.rpc('moderate_product_review', {
      p_review_id: parsed.data.reviewId,
      p_expected_status: parsed.data.expectedStatus,
      p_status: parsed.data.status,
    });
    if (error?.message === 'This review changed. Refresh the list and try again.') {
      return { success: false, error: error.message };
    }
    if (error) throw error;
    revalidatePath('/admin/products');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    console.error('Could not moderate product review.', error);
    return { success: false, error: 'The review decision could not be saved.' };
  }
}
