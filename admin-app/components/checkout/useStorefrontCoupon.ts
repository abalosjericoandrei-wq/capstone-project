'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/auth/AuthProvider';
import { readStorefrontCoupon, storefrontCouponQueryKey } from '@/data/commerce/discounts-client';
import { scheduleDiscountChange } from '@/components/commerce/useDiscountRealtime';
import type { DiscountQuoteRow } from '@/lib/validations/product-discount';

export function useStorefrontCoupon(items: { variantId: string; quantity: number }[], signature: string) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<{ signature: string; code: string; userId: string | null } | null>(null);
  const code = selection?.signature === signature && selection.userId === userId ? selection.code : null;
  const queryKey = [...storefrontCouponQueryKey, userId, signature, code] as const;
  const quote = useQuery({
    queryKey,
    enabled: Boolean(code),
    queryFn: ({ signal }) => readStorefrontCoupon(code ?? '', items, signal),
    staleTime: Infinity,
    retry: false,
  });
  const expiresAt = quote.data?.expiresAt;

  useEffect(() => {
    if (!code || expiresAt == null) return;
    return scheduleDiscountChange(expiresAt, () => {
      void queryClient.invalidateQueries({ queryKey: storefrontCouponQueryKey });
    });
  }, [code, expiresAt, queryClient]);

  function onApplied(nextCode: string, rows: DiscountQuoteRow[], nextExpiry?: number | null) {
    queryClient.setQueryData([...storefrontCouponQueryKey, userId, signature, nextCode], {
      rows, expiresAt: nextExpiry ?? null,
    });
    setSelection({ signature, code: nextCode, userId });
  }

  return {
    activePreview: code && quote.isSuccess ? { code, rows: quote.data.rows } : null,
    onApplied,
    onCleared: () => setSelection(null),
    couponError: quote.error?.message,
    checkingCoupon: Boolean(code) && quote.isFetching,
  };
}
