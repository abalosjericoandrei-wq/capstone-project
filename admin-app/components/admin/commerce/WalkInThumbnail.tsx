import { Package } from 'lucide-react';
import { ProductImage } from '@/components/shop/ProductImage';
import type { WalkInCatalogItem } from '@/data/commerce/walk-in-sales';

export function WalkInThumbnail({ product, small = false }: { product: WalkInCatalogItem; small?: boolean }) {
  const path = product.variant_image_path || product.product_image_path;
  const frame = small ? 'w-12' : 'w-16 sm:w-24';
  return path ? (
    <ProductImage path={path} alt="" loading="lazy" sizes={small ? '48px' : '(max-width: 639px) 64px, 96px'}
      className={`${frame} shrink-0 rounded-md border bg-white!`} />
  ) : (
    <div className={`${frame} flex aspect-[4/3] shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground`}>
      <Package className="size-5" aria-hidden="true" />
    </div>
  );
}
