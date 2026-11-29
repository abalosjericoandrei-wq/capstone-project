'use client';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getCustomerProfileAction, type CustomerProfile } from '@/data/actions/profile';
import { checkoutOptions } from '@/data/commerce/checkout-options-client';
import { customerProfileQueryKey } from '@/data/commerce/customer-query-keys';

export class CustomerProfileQueryError extends Error {}

export function useCustomerProfileQuery(userId: string) {
  return useQuery({
    queryKey: [...customerProfileQueryKey, userId],
    queryFn: async () => {
      const result = await getCustomerProfileAction();
      if (!result.success) throw new CustomerProfileQueryError(result.error);
      return result.data;
    },
    enabled: Boolean(userId),
    retry: false,
    staleTime: 30_000,
    gcTime: Infinity,
  });
}

export function useInvalidateCustomerProfileQuery(userId: string) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      queryKey: [...customerProfileQueryKey, userId],
    });
}

export async function syncCustomerPhoneCache(queryClient: QueryClient, userId: string, phoneNumber: string | null, verifiedAt: string | null) {
  const profileKey = [...customerProfileQueryKey, userId];
  const checkoutKey = checkoutOptions(userId).queryKey;
  await Promise.all([
    queryClient.cancelQueries({ queryKey: profileKey, exact: true }),
    queryClient.cancelQueries({ queryKey: checkoutKey, exact: true }),
  ]);
  queryClient.setQueryData<CustomerProfile>(profileKey, (current) => current && ({
    ...current, phone_number: phoneNumber, phone_verified_at: verifiedAt,
  }));
  queryClient.setQueryData(checkoutKey, (current) => current && ({
    ...current, customerPhoneNumber: phoneNumber, customerPhoneVerified: Boolean(verifiedAt),
  }));
  void queryClient.invalidateQueries({ queryKey: profileKey });
  void queryClient.invalidateQueries({ queryKey: checkoutKey });
}
