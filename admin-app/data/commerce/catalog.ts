import { createPublicClient } from '@/data/supabase/public';
import { shopPageSize, type ShopCatalogFilters } from '@/lib/validations/storefront-catalog-page';
import { unstable_rethrow } from 'next/navigation';
import { readCatalogDetails, readCatalogPage } from '@/data/commerce/catalog-rpc';
import type { Database } from '@/types/database';

type Product = Database['public']['Tables']['products']['Row'];
type Variant = Database['public']['Tables']['product_variants']['Row'];

export type CatalogVariant = Pick<
  Variant,
  | 'id'
  | 'product_id'
  | 'sku'
  | 'name'
  | 'specifications'
  | 'price_minor'
  | 'reservation_minor'
  | 'home_credit_downpayment_minor'
  | 'image_path'
> & {
  list_price_minor: number;
  discount_unit_minor: number;
  discount_name: string | null;
  stockByBranch: {
    branchId: string;
    stock: number | null;
    available: boolean;
  }[];
};

export type CatalogProduct = Pick<
  Product,
  | 'id'
  | 'slug'
  | 'name'
  | 'description'
  | 'product_type'
  | 'category_id'
  | 'subcategory_id'
  | 'image_path'
  | 'is_demo'
> & {
  categoryName: string | null;
  subcategoryName: string | null;
  stockSummary: { available: boolean; stock: number | null };
  ratingSummary: {
    averageRating: number;
    reviewCount: number;
  };
  variants: CatalogVariant[];
};

export type CatalogData = {
  products: CatalogProduct[];
  branches: { id: string; name: string }[];
};

type CatalogResult =
  | { data: CatalogData; error: null }
  | { data: null; error: string };

function catalogErrorDetails(error: unknown) {
  if (!(error instanceof Error)) return { message: String(error) };

  return {
    name: error.name,
    message: error.message,
    code: 'code' in error ? error.code : undefined,
    details: 'details' in error ? error.details : undefined,
    hint: 'hint' in error ? error.hint : undefined,
  };
}

export type ShopCatalogPage = {
  products: CatalogProduct[];
  total: number;
  facets: { category_id: string; category_name: string; subcategory_id: string; subcategory_name: string }[];
};

export async function getShopCatalogPage(filters: ShopCatalogFilters): Promise<ShopCatalogPage | null> {
  try {
    return await readCatalogPage(createPublicClient(), filters, shopPageSize);
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load the storefront catalog page.', catalogErrorDetails(error));
    return null;
  }
}

export async function getFeaturedStorefrontBikes(): Promise<CatalogProduct[] | null> {
  try {
    const page = await readCatalogPage(createPublicClient(), {
      search: '', category: null, subcategory: null, inStock: false, sort: 'top-rated', page: 1,
    }, 4, undefined, 'ebike');
    return page.products;
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load featured e-bikes.', catalogErrorDetails(error));
    return null;
  }
}

export async function getStorefrontProductSlugs(): Promise<{ slug: string }[]> {
  const client = createPublicClient();
  const paths: { slug: string }[] = [];
  for (let page = 1; ; page += 1) {
    try {
      const { products, total } = await readCatalogPage(client, {
        search: '', category: null, subcategory: null, inStock: false, sort: 'featured', page,
      }, shopPageSize);
      paths.push(...products.map(({ slug }) => ({ slug })));
      if (!products.length || page * shopPageSize >= total) return paths;
    } catch (error) {
      unstable_rethrow(error);
      console.error('Could not prebuild all storefront product paths.', catalogErrorDetails(error));
      return paths;
    }
  }
}

export async function getStoreCatalog(slug: string): Promise<CatalogResult> {
  try {
    return { data: await readCatalogDetails(createPublicClient(), slug), error: null };
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load the storefront catalog.', catalogErrorDetails(error));
    return { data: null, error: 'The catalog could not be loaded. Please try again later.' };
  }
}
