'use client';

import { getCheckoutCartPricing } from '@/data/commerce/checkout-pricing';
import { useCartVariantsQuery } from '@/data/commerce/catalog-client';
import { useStorefrontCoupon } from '@/components/checkout/useStorefrontCoupon';
import type { CheckoutOptions } from '@/data/commerce/checkout-options';
import type { Fulfillment } from '@/types/commerce-tables';

type CheckoutItems = Parameters<typeof getCheckoutCartPricing>[0]['items'];

export function useCheckoutPricing({
  items,
  fulfillment,
  branchId,
  branches,
  deliveryFee,
}: {
  items: CheckoutItems;
  fulfillment: Fulfillment;
  branchId: string;
  branches: CheckoutOptions['branches'];
  deliveryFee: number;
}) {
  const { data: variants = [], error: queryError, isFetching } =
    useCartVariantsQuery(items.map((item) => item.variantId), true);
  const catalogError = queryError instanceof Error
    ? queryError.message
    : queryError ? 'Cart item details could not be loaded.' : null;
  const loadingCart = items.length > 0 && isFetching;
  const cartSignature = JSON.stringify(items.map(
    ({ variantId, quantity }) => [variantId, quantity]
  ));
  const { activePreview, onApplied, onCleared, couponError, checkingCoupon } = useStorefrontCoupon(items, cartSignature);

  const pricing = getCheckoutCartPricing({
    items,
    variants,
    quoteRows: activePreview?.rows ?? [],
    fulfillment,
    branchId,
    branches,
    deliveryFee,
  });

  return {
    ...pricing,
    activePreview,
    onApplied,
    onCleared,
    cartSignature,
    catalogError,
    loadingCart: loadingCart || checkingCoupon,
    couponError,
  };
}
