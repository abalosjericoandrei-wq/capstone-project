'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { quoteDeliveryAction } from '@/data/actions/delivery-quote';
import { searchBranchLocations } from '@/data/location-search';
import type { PhilippineAddressValues } from '@/components/admin/commerce/PhilippineAddressFields';
import type { DeliveryPin } from './DeliveryDestination';

function areaKey(address: PhilippineAddressValues) {
  return JSON.stringify([address.provinceCode, address.cityCode, address.barangayCode]);
}

export function useDeliveryQuote(userId: string, delivery: boolean, address: PhilippineAddressValues, variantIds: string[]) {
  const region = areaKey(address);
  const [chosen, setChosen] = useState<{ region: string; pin: DeliveryPin; confirmed: boolean } | null>(null);
  const incompleteBarangayRegion = areaKey({ ...address, barangayCode: '' });
  const matchesRegion = chosen?.region === region ||
    (chosen?.confirmed && address.provinceCode && address.cityCode && chosen.region === incompleteBarangayRegion);
  const manualPin = matchesRegion ? chosen?.pin ?? null : null;
  const inside = address.provinceCode === '042100000';
  const area = [address.barangay, address.city, address.province, 'Philippines'].filter(Boolean).join(', ');
  const geocode = useQuery({
    queryKey: ['delivery-pin-area', area],
    enabled: delivery && Boolean(address.provinceCode) && !manualPin,
    retry: false,
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      signal.throwIfAborted();
      const [result] = await searchBranchLocations(area, signal);
      return result ? { latitude: result.latitude, longitude: result.longitude } : null;
    },
  });
  const destination = manualPin ?? (address.provinceCode ? geocode.data ?? null : null);
  const enabled = Boolean(userId && delivery && variantIds.length && (inside || destination));
  const query = useQuery({
    queryKey: ['delivery-quote', userId, address, variantIds, destination],
    enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, 450));
      signal.throwIfAborted();
      const result = await quoteDeliveryAction({
        ...address,
        provinceCode: address.provinceCode || undefined,
        cityCode: address.cityCode || undefined,
        barangayCode: address.barangayCode || undefined,
        destination,
        variantIds,
      });
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
  });

  return {
    quote: enabled ? query.data : undefined,
    loading: enabled && query.isFetching,
    error: enabled ? query.error?.message : undefined,
    retry: () => void query.refetch(),
    destination,
    locating: !manualPin && geocode.isFetching,
    pinConfirmed: Boolean(manualPin && chosen?.confirmed),
    reviewPin: () => setChosen((current) => current?.confirmed ? { ...current, confirmed: false } : current),
    selectPin: (pin: DeliveryPin, selectedAddress = address, confirmed = true) =>
      setChosen({ region: areaKey(selectedAddress), pin, confirmed }),
  };
}
