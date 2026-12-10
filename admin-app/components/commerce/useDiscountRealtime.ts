'use client';

import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import type { RealtimeConnectionState } from '@/types/realtime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/data/supabase/client';
import { subscribeDiscountChanges } from '@/data/commerce/discount-realtime';
import { createVisibleRefresh } from '@/data/visible-refresh';
import { cartVariantsQueryKey, storefrontCatalogQueryKey } from '@/data/commerce/catalog-query-keys';
import { storefrontCouponQueryKey } from '@/data/commerce/discounts-client';

const discountScheduleKey = ['storefront', 'discount-next-change'] as const;

export function scheduleDiscountChange(at: number, refresh: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    const delay = at - Date.now();
    if (delay <= 0) refresh();
    else timer = setTimeout(schedule, Math.min(delay, 2_147_483_647));
  }
  timer = setTimeout(schedule, 0);
  return () => clearTimeout(timer);
}

export function useDiscountRealtime(onChange: () => void | Promise<unknown>) {
  const notifyChange = useEffectEvent(onChange);
  const [connection, setConnection] = useState<RealtimeConnectionState>('connecting');
  useEffect(() => {
    const refresh = createVisibleRefresh(() => notifyChange(), { refreshOnVisible: true });
    const unsubscribe = subscribeDiscountChanges((event) => {
      if (event !== 'changed') setConnection(event);
      if (event !== 'disconnected') refresh.request();
    });
    return () => {
      refresh.dispose();
      unsubscribe();
    };
  }, []);
  return connection;
}

export function useStorefrontDiscountRealtime() {
  const queryClient = useQueryClient();

  const schedule = useQuery({
    queryKey: discountScheduleKey,
    queryFn: async () => {
      const { data, error } = await createClient().rpc('storefront_discount_next_change');
      if (error) throw error;
      return data === null ? null : Date.now() + Math.max(1, Math.ceil(data));
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const refreshPrices = useCallback(() => Promise.all([
    queryClient.invalidateQueries({ queryKey: storefrontCatalogQueryKey }),
    queryClient.invalidateQueries({ queryKey: cartVariantsQueryKey }),
    queryClient.invalidateQueries({ queryKey: storefrontCouponQueryKey }),
    queryClient.invalidateQueries({ queryKey: discountScheduleKey }),
  ]), [queryClient]);

  useEffect(() => {
    if (schedule.data == null) return;
    return scheduleDiscountChange(schedule.data, () => { void refreshPrices(); });
  }, [refreshPrices, schedule.data]);

  useDiscountRealtime(refreshPrices);
}
