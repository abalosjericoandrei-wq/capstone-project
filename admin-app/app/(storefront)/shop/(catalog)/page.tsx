import { getShopCatalogPage } from "@/data/commerce/catalog";
import { getPublicStorefrontInfo } from '@/data/commerce/storefront-home';
import { Suspense } from 'react';
import { ShopCatalogSkeleton } from '@/components/shop/ShopCatalogSkeleton';
import { ShopProductBrowser } from '@/components/shop/ShopProductBrowser';

export const revalidate = 900;
export const metadata = { title: 'Shop' };

export default async function ShopPage() {
  const [{ branches }, initialData] = await Promise.all([
    getPublicStorefrontInfo(),
    getShopCatalogPage({ search: '', category: null, subcategory: null, branch: null, inStock: false, sort: 'featured', page: 1 }),
  ]);
  return (
    <div id="shop-catalog" className="mx-auto max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Shop the NJET collection</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">
          Browse e-bikes, spare parts, and accessories. Choose a branch to check local availability.
        </p>
      </header>
      <Suspense fallback={<ShopCatalogSkeleton showHero={false} />}>
        <ShopProductBrowser initialData={initialData ?? undefined} branches={(branches.data ?? []).map(({ id, name }) => ({ id, name }))} />
      </Suspense>
    </div>
  );
}
