import { cache } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { getStorefrontBranches } from '@/data/commerce/storefront-branches';
import { getStorefrontBusinessInfo } from '@/data/commerce/system-settings';
import { createPublicClient } from '@/data/supabase/public';

export const getPublicStorefrontInfo = cache(async () => {
  const client = createPublicClient();
  const [business, branches] = await Promise.all([
    getStorefrontBusinessInfo(client),
    getStorefrontBranches(),
  ]);
  return { business, branches };
});

const reviewsSchema = z.array(z.object({
  id: z.string(), product_name: z.string(), slug: z.string(),
  rating: z.number(), comment: z.string().nullable(),
  reviewer_name: z.string().nullable(), branch_name: z.string(),
}));

export type StorefrontHomeReview = z.infer<typeof reviewsSchema>[number];

export async function getStorefrontHomeReviews(): Promise<StorefrontHomeReview[]> {
  try {
    const client = createPublicClient();
    const { data, error } = await client.rpc('storefront_home_reviews');
    if (error) throw error;
    return reviewsSchema.parse(data).filter((review) => Boolean(review.comment?.trim()));
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load the storefront reviews.', error);
    return [];
  }
}

export async function getStorefrontPaymentOptions(): Promise<string[]> {
  const labels = new Map([
    ['home credit', 'Home Credit'],
    ['cash on pickup', 'Cash on Pickup'],
    ['cash on delivery', 'Cash on Delivery'],
  ]);

  try {
    const client = createPublicClient();
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client.from('payment_recipients')
        .select('payment_method_name')
        .eq('active', true)
        .order('payment_method_name')
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const { payment_method_name } of data) {
        const label = payment_method_name.trim();
        const key = label.toLowerCase();
        if (label && !labels.has(key)) labels.set(key, label);
      }
      if (data.length < pageSize) break;
    }
  } catch (error) {
    console.error('Could not load storefront payment options.', error);
  }

  return [...labels.values()];
}
