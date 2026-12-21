'use client';

import type { ReactNode } from 'react';
import { WalkInThumbnail } from './WalkInThumbnail';
import { Minus, Plus, Trash2 } from 'lucide-react';
import type {
  WalkInCartLine,
  WalkInCatalogItem,
} from '@/data/commerce/walk-in-sales';
import { formatPhp } from '@/lib/commerce';
import { OrderPhysicalUnitSelector } from '@/components/admin/commerce/OrderPhysicalUnitSelector';
import { Button } from '@/components/ui/Button';
import { ProductPrice } from '@/components/shop/ProductPrice';

export function WalkInSaleCart({
  couponInput,
  products,
  cart,
  totalMinor,
  discountTotal,
  disabled,
  onQuantityChange,
  onRemove,
  onAssignUnit,
}: {
  couponInput: ReactNode;
  products: WalkInCatalogItem[];
  cart: WalkInCartLine[];
  totalMinor: number;
  discountTotal: number;
  disabled: boolean;
  onQuantityChange: (variantId: string, quantity: number) => void;
  onRemove: (variantId: string) => void;
  onAssignUnit: (variantId: string, slot: number, unitId: string) => void;
}) {
  const productByVariant = new Map(
    products.map((product) => [product.variant_id, product])
  );

  const assignedIds = new Set(cart.flatMap((line) => line.unitIds ?? []));

  return (
    <section className="space-y-3">
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Current sale</h2>
        <span className="text-sm text-muted-foreground">
          {cart.reduce((sum, item) => sum + item.quantity, 0)} items
        </span>
      </header>
      {cart.length ? (
        <ul className="divide-y">
          {cart.map((line) => {
            const product = productByVariant.get(line.variantId);
            return (
              <li key={line.variantId} className="space-y-2 py-3 first:pt-0">
                <div className="flex items-start gap-2">
                  {product && <WalkInThumbnail product={product} small />}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">
                      {product?.product_name ?? 'Product unavailable'}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {product
                        ? `${product.variant_name} · ${product.sku} · ${formatPhp(product.price_minor)} each`
                        : 'Remove this item before completing the sale.'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={disabled}
                    aria-label={`Remove ${product?.product_name ?? 'unavailable product'}`}
                    onClick={() => onRemove(line.variantId)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
                {product && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={disabled || line.quantity <= 1}
                        aria-label={`Decrease ${product.product_name} quantity`}
                        onClick={() =>
                          onQuantityChange(line.variantId, line.quantity - 1)
                        }
                      >
                        <Minus className="size-4" aria-hidden="true" />
                      </Button>
                      <span className="min-w-8 text-center text-sm tabular-nums">
                        {line.quantity}
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={disabled || line.quantity >= product.stock || line.quantity >= 99}
                        aria-label={`Increase ${product.product_name} quantity`}
                        onClick={() =>
                          onQuantityChange(line.variantId, line.quantity + 1)
                        }
                      >
                        <Plus className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <ProductPrice
                      priceMinor={product.price_minor * line.quantity}
                      listPriceMinor={product.list_price_minor * line.quantity}
                      className="justify-end text-sm tabular-nums"
                    />
                  </div>
                )}
                {product?.product_type === 'ebike' && (
                  <div className="grid gap-2">
                    {Array.from({ length: line.quantity }, (_, slot) => {
                      const selected = line.unitIds?.[slot] ?? '';
                      const excludedIds = new Set(Array.from(assignedIds).filter((id): id is string => id !== null && id !== selected));
                      return (
                        <OrderPhysicalUnitSelector key={slot}
                          label={`${product.product_name} · ${product.variant_name} · Unit ${slot + 1}`}
                          units={product.physicalUnits ?? []} selected={selected} excludedIds={excludedIds}
                          disabled={disabled} onChange={(id) => onAssignUnit(line.variantId, slot, id)} />
                      );
                    })}
                  </div>
                )}
                {product && line.quantity > product.stock && (
                  <p className="text-sm text-destructive" role="alert">
                    Only {product.stock} available at this branch.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Add products from the catalog to start a sale.
        </p>
      )}
      <div className="space-y-2 border-t pt-3 text-sm">
        <p className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatPhp(totalMinor + discountTotal)}</span>
        </p>
        {couponInput}
        {discountTotal > 0 && (
          <p className="flex justify-between text-primary">
            <span>Discount</span>
            <span className="tabular-nums">-{formatPhp(discountTotal)}</span>
          </p>
        )}
      </div>
      <div className="flex justify-between border-t pt-3 text-lg font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{formatPhp(totalMinor)}</span>
      </div>
    </section>
  );
}
