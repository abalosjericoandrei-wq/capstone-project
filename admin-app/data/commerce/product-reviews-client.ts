'use client';

import type { ActionResult } from '@/data/actions/auth';
import { createClient } from '@/data/supabase/client';
import {
  productRatingSummaryRowsSchema,
  productReviewIdSchema,
  productReviewPageSchema,
  publishedProductReviewsSchema,
} from '@/lib/validations/product-review';

export type PublishedProductReview = {
  review_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewer_name: string | null;
  is_anonymous: boolean;
  reviewer_avatar_url: string | null;
  variant_name: string | null;
};

export async function getProductRatingSummary(
  productId: unknown
): Promise<ActionResult<{ averageRating: number; reviewCount: number }>> {
  const parsed = productReviewIdSchema.safeParse(productId);
  if (!parsed.success) return { success: false, error: 'Invalid product.' };

  try {
    const supabase = createClient();
    const { data, error } = await supabase.rpc(
      'published_product_rating_summary',
      { p_product_id: parsed.data }
    );
    if (error) throw error;
    const summary = productRatingSummaryRowsSchema.safeParse(data);
    if (!summary.success || summary.data.length !== 1 || !summary.data[0]) {
      throw new Error('Product rating response failed validation.');
    }
    const row = summary.data[0];
    return {
      success: true,
      data: {
        averageRating: row.average_rating,
        reviewCount: row.review_count,
      },
    };
  } catch (error) {
    console.error('Could not load product rating summary.', error);
    return { success: false, error: 'Product ratings could not be loaded.' };
  }
}

export async function getPublishedProductReviews(
  payload: unknown
): Promise<ActionResult<PublishedProductReview[]>> {
  const parsed = productReviewPageSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Choose a valid review page.' };
  try {
    const supabase = createClient();
    const { data, error } = await supabase.rpc('published_product_reviews', {
      p_product_id: parsed.data.productId,
      p_limit: parsed.data.limit,
      p_offset: parsed.data.offset,
    });
    if (error) throw error;
    const reviews = publishedProductReviewsSchema.safeParse(data);
    if (!reviews.success) throw new Error('Product reviews response failed validation.');
    return { success: true, data: reviews.data };
  } catch (error) {
    console.error('Could not load published product reviews.', error);
    return { success: false, error: 'Product reviews could not be loaded.' };
  }
}
