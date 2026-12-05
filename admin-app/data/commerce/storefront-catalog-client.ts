'use client';

import type { CatalogData, ShopCatalogPage } from '@/data/commerce/catalog';
import { useAuth } from '@/components/auth/AuthProvider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { shopCatalogFiltersSchema, shopPageSize, type ShopCatalogFilters } from '@/lib/validations/storefront-catalog-page';
import { readCatalogDetails, readCatalogPage } from '@/data/commerce/catalog-rpc';
import { createClient } from '@/data/supabase/client';
import { storefrontCatalogQueryKey } from '@/data/commerce/catalog-query-keys';

export class StorefrontCatalogQueryError extends Error {}

export function useStorefrontCatalogQuery(slug: string, initialData?: CatalogData) {
  const { user } = useAuth();
  return useQuery({
    placeholderData: initialData,
    queryKey: [...storefrontCatalogQueryKey, slug, user?.id ?? null],
    queryFn: async () => {
      if (slug.length > 200 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new StorefrontCatalogQueryError('Invalid product address.');
      }
      try {
        return await readCatalogDetails(createClient(), slug);
      } catch {
        throw new StorefrontCatalogQueryError('The catalog could not be loaded. Please try again later.');
      }
    },
    retry: false,
    staleTime: 15_000,
    gcTime: 30 * 60_000,
  });
}

export function useInvalidateStorefrontCatalogQuery() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: storefrontCatalogQueryKey });
}

export function useShopCatalogPage(filters: ShopCatalogFilters, initialData?: ShopCatalogPage) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: [...storefrontCatalogQueryKey, 'shop', userId, filters],
    queryFn: async () => {
      const parsed = shopCatalogFiltersSchema.safeParse(filters);
      if (!parsed.success) {
        throw new StorefrontCatalogQueryError('Choose valid catalog filters and try again.');
      }
      try {
        return await readCatalogPage(createClient(), parsed.data, shopPageSize);
      } catch {
        throw new StorefrontCatalogQueryError('The catalog could not be loaded. Please try again later.');
      }
    },
    initialData: userId === null ? initialData : undefined,
    // Retain filter options while loading without carrying results across sign-in or sign-out.
    placeholderData: (previous, query) =>
      initialData ?? (query?.queryKey.at(-2) === userId ? previous : undefined),
    retry: false,
    staleTime: 15_000,
  });
}
