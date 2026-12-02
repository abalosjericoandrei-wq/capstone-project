'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ShoppingCart } from 'lucide-react';
import { formatPhp } from '@/lib/commerce';
import { toast } from 'sonner';
import { useCart } from '@/components/cart/CartProvider';
import { MAX_CART_QUANTITY } from '@/data/cart';
import { useCartQuantityAvailability } from '@/data/commerce/cart-quantity-availability';
import { Button } from '@/components/ui/Button';

export function AddToCartButton({
  variantId,
  maxQuantity,
  branchId,
  priceMinor,
  branches,
}: {
  variantId: string;
  maxQuantity: number | null;
  branchId: string;
  priceMinor: number;
  branches: { id: string; name: string }[];
}) {
  const { addItem, items, replaceWithItem } = useCart();
  const [replaceOpen, setReplaceOpen] = useState(false);
  const conflict = items.find((entry) => entry.branchId !== branchId);
  const item = conflict ? undefined : items.find((entry) => entry.variantId === variantId);
  const currentBranch = branches.find(({ id }) => id === conflict?.branchId)?.name ?? 'another or unassigned branch';
  const incomingBranch = branches.find(({ id }) => id === branchId)?.name ?? 'the selected branch';
  const nextQuantity = (item?.quantity ?? 0) + 1;
  const needsAvailability = maxQuantity === null && nextQuantity <= MAX_CART_QUANTITY;
  const availability = useCartQuantityAvailability(variantId, branchId, nextQuantity, needsAvailability);
  const atStockLimit = nextQuantity > (maxQuantity ?? MAX_CART_QUANTITY) || (needsAvailability && availability.data === false);
  const checkingAvailability = needsAvailability && availability.isPending;
  const availabilityFailed = needsAvailability && availability.isError;
  const label = checkingAvailability ? 'Checking availability?'
    : availabilityFailed ? 'Availability could not be checked'
    : atStockLimit && !item ? 'Out of stock'
    : atStockLimit ? 'Maximum available quantity in cart'
    : 'Add to Cart';

  const handleAdd = () => {
    if (conflict) { setReplaceOpen(true); return; }
    const result = addItem(variantId, maxQuantity ?? nextQuantity, branchId);
    if (result.success) {
      toast.success('Added to your cart.');
    } else {
      toast.error(result.error);
    }
  };

  return (
    <>
      <Button
        data-chat-clearance
        type="button"
        size={null} className="min-h-11 w-full whitespace-normal rounded-lg px-3 py-3.5 font-semibold"
        onClick={handleAdd}
        disabled={atStockLimit || checkingAvailability || availabilityFailed}
      >
        <ShoppingCart className="mr-2 h-4 w-4" aria-hidden="true" />
        {label}{!checkingAvailability && !availabilityFailed && !atStockLimit && ' · ' + formatPhp(priceMinor)}
      </Button>
      {replaceOpen && (
        <Modal open title="Replace current cart?" onClose={() => setReplaceOpen(false)}
          footer={<div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReplaceOpen(false)}>Keep current cart</Button>
            <Button type="button" disabled={atStockLimit || checkingAvailability || availabilityFailed} onClick={() => {
              const result = replaceWithItem(variantId, maxQuantity ?? nextQuantity, branchId);
              if (!result.success) { toast.error(result.error); return; }
              setReplaceOpen(false);
              toast.success('Cart replaced.');
            }}>Replace cart</Button>
          </div>}>
          <p>Your cart has items from {currentBranch}. Each order is fulfilled by one branch. Replace your cart with this item from {incomingBranch}?</p>
        </Modal>
      )}
      {availabilityFailed && (
        <Button variant="link" size={null} type="button" className="mt-2 min-h-11 underline" onClick={() => void availability.refetch()}>
          Retry availability check
        </Button>
      )}
    </>
  );
}
