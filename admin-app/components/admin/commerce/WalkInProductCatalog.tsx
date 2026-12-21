'use client';

import { useState } from 'react';
import { Search } from 'lucide-react';
import type { WalkInCatalogItem } from '@/data/commerce/walk-in-sales';
import { productTypeLabel } from '@/lib/commerce';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ProductPrice } from '@/components/shop/ProductPrice';
import { WalkInThumbnail } from './WalkInThumbnail';

export function WalkInProductCatalog({
  products, cartQuantities, disabled, hasItems, loading, failed, onAdd,
}: {
  products: WalkInCatalogItem[];
  cartQuantities: Map<string, number>;
  disabled: boolean;
  hasItems: boolean;
  loading: boolean;
  failed: boolean;
  onAdd: (product: WalkInCatalogItem) => void;
}) {
  const [search, setSearch] = useState('');
  const [stockOnly, setStockOnly] = useState(true);
  const term = search.trim().toLowerCase();
  const visible = products.filter((item) =>
    (!stockOnly || item.stock > 0) &&
    [item.product_name, item.variant_name, item.sku].some((value) => value.toLowerCase().includes(term))
  );

  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <header className={`sticky z-10 space-y-2 rounded-t-xl border-b bg-card p-3 sm:p-4 ${hasItems ? "top-[102px] lg:top-16" : "top-16"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Product catalog</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={stockOnly}
              onChange={(event) => setStockOnly(event.target.checked)} />
            In-stock products only
          </label>
        </div>
        <Input
          aria-label="Search products"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
          placeholder="Search product, variant, or SKU"
          leadingIcon={<Search className="size-4" aria-hidden="true" />}
        />
      </header>
      {loading || failed || !visible.length ? (
        <p role="status" className="p-4 text-sm text-muted-foreground">
          {loading ? 'Loading branch stock…' : failed ? 'Branch stock unavailable.'
            : stockOnly ? 'No matching products in stock. Clear the stock filter to see unavailable products.'
            : 'No matching products.'}
        </p>
      ) : (
        <ul className="divide-y px-3 sm:px-4">
          {visible.map((item) => {
            const quantity = cartQuantities.get(item.variant_id) ?? 0;
            const remaining = item.stock - quantity;
            return (
              <li key={item.variant_id} className="flex scroll-mt-56 items-center gap-2 py-3 text-sm sm:gap-3">
                <WalkInThumbnail product={item} />
                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
                  <div>
                    <h3 className="font-semibold">{item.product_name} · {item.variant_name}</h3>
                    <p className="text-xs text-muted-foreground">{productTypeLabel(item.product_type)} · {item.sku}</p>
                  </div>
                  <div>
                    <ProductPrice priceMinor={item.price_minor} listPriceMinor={item.list_price_minor} className="text-sm" />
                    <p className={item.stock ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
                      {!item.stock ? 'Out of stock' : remaining < 0 ? 'Over stock limit'
                        : !remaining ? 'All units in cart' : quantity >= 99 ? 'Quantity limit reached' : remaining + ' available'}
                    </p>
                  </div>
                </div>
                <Button type="button" size="sm" variant="outline" disabled={disabled || remaining <= 0 || quantity >= 99}
                  aria-label={`Add ${item.product_name} · ${item.variant_name}`} onClick={() => onAdd(item)}>
                  Add
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
