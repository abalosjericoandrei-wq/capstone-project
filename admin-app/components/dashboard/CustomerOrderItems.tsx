import { Package } from 'lucide-react';
import type { CustomerOrder } from '@/data/commerce/customer-orders';
import { formatPhp, slugify } from '@/lib/commerce';
import { ProductImage } from '@/components/shop/ProductImage';
import { ProductPrice } from '@/components/shop/ProductPrice';
import { CustomerOrderReviewActions } from './CustomerOrderReviewActions';

export const orderDate = new Intl.DateTimeFormat('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
});

function variantLabel(item: CustomerOrder['items'][number]) {
  const name = item.variant_name.trim();
  return slugify(name) === slugify(item.product_name) || /^default( variant)?$/i.test(name) ? '' : name;
}

export function CustomerOrderItems({ order, detailed = false }: { order: CustomerOrder; detailed?: boolean }) {
  return (
    <ul className={detailed ? "divide-y text-sm [&>li]:py-3 [&>li:first-child]:pt-0 [&>li:last-child]:pb-0" : "space-y-2 text-sm"}>
      {order.items.map(item => (
        <li key={item.id} className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
          <div className="row-span-2 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border bg-secondary sm:row-span-1">
            {item.imageUrl ? (
              <ProductImage path={null} srcOverride={item.imageUrl} alt="" sizes="64px" className="w-full" />
            ) : <Package className="size-5 text-muted-foreground" aria-hidden="true" />}
          </div>
          <div>
            <p className="font-semibold">{item.product_name}</p>
            <p className="text-xs text-muted-foreground">
              {[variantLabel(item), 'Qty ' + item.quantity, detailed && item.quantity > 1 && formatPhp(item.unit_price_minor) + ' each'].filter(Boolean).join(' · ')}
            </p>
          </div>
          <ProductPrice priceMinor={item.unit_price_minor * item.quantity}
            listPriceMinor={item.regular_unit_price_minor * item.quantity}
            className="min-w-0 tabular-nums sm:max-w-60 sm:justify-end" />
        </li>
      ))}
    </ul>
  );
}

export function CustomerOrderReviews({ order, compact = false }: { order: CustomerOrder; compact?: boolean }) {
  const reviewItems = order.status === 'completed' && order.order_source === 'online'
    ? order.items.flatMap((item) =>
        item.productId
          ? [{
              id: item.productId,
              name: [item.product_name, variantLabel(item)].filter(Boolean).join(' · '),
              orderItemId: item.id,
            }]
          : []
      )
    : [];

  if (!reviewItems.length) return null;
  return <CustomerOrderReviewActions compact={compact} orderId={order.id} orderNumber={order.order_number} items={reviewItems} />;
}
