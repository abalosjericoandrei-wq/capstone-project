import type { SupabaseClient } from '@supabase/supabase-js';
import { shopCatalogPageSchema, type ShopCatalogFilters } from '@/lib/validations/storefront-catalog-page';
import { StorefrontBranchOptionsSchema } from '@/lib/validations/storefront-catalog';
import type { CatalogData, CatalogProduct, ShopCatalogPage } from '@/data/commerce/catalog';
import type { Database } from '@/types/database';

export async function readCatalogPage(
  supabase: SupabaseClient<Database>,
  filters: Omit<ShopCatalogFilters, 'sort'> & { sort: ShopCatalogFilters['sort'] | 'top-rated' },
  pageSize: number,
  slug?: string,
  productType?: CatalogProduct['product_type'],
): Promise<ShopCatalogPage> {
  const result = await supabase.rpc('storefront_catalog_page', {
    p_search: filters.search,
    p_category: filters.category,
    p_subcategory: filters.subcategory,
    p_in_stock: filters.inStock,
    p_sort: filters.sort,
    p_page: filters.page,
    p_page_size: pageSize,
    ...(filters.branch ? { p_branch_id: filters.branch } : {}),
    ...(slug === undefined ? {} : { p_slug: slug }),
    ...(productType === undefined ? {} : { p_product_type: productType }),
  });
  if (result.error) throw result.error;
  return shopCatalogPageSchema.parse(result.data);
}

export async function readCatalogDetails(
  supabase: SupabaseClient<Database>,
  slug: string,
): Promise<CatalogData> {
  const [page, branches] = await Promise.all([
    readCatalogPage(supabase, {
      search: '', category: null, subcategory: null,
      inStock: false, sort: 'featured', page: 1,
    }, 1, slug),
    supabase.rpc('storefront_branch_options'),
  ]);
  if (branches.error) throw branches.error;
  return { products: page.products, branches: StorefrontBranchOptionsSchema.parse(branches.data) };
}
