'use server';

import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { getCommerceCatalogData, getCommerceStockData } from '@/data/commerce/admin-queries';
import { PERMISSIONS } from '@/lib/permissions';

type CommerceCatalogData = NonNullable<
  Awaited<ReturnType<typeof getCommerceCatalogData>>['data']
>;

export async function getCommerceCatalogDataAction(): Promise<
  ActionResult<CommerceCatalogData>
> {
  const { supabase } = await requirePermission(
    PERMISSIONS.productsRead,
    '/admin/products'
  );
  const result = await getCommerceCatalogData(supabase);
  if (!result.data) {
    return {
      success: false,
      error: result.error ?? 'Commerce data is unavailable.',
    };
  }
  return { success: true, data: result.data };
}

export async function getCommerceStockDataAction(): Promise<
  ActionResult<NonNullable<Awaited<ReturnType<typeof getCommerceStockData>>['data']>>
> {
  const { supabase, profile } = await requirePermission(PERMISSIONS.productsRead, '/admin/products');
  const result = await getCommerceStockData(supabase, profile.branch_id);
  if (!result.data) return { success: false, error: result.error ?? 'Stock data is unavailable.' };
  return { success: true, data: result.data };
}
