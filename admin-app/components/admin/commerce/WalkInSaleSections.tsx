'use client';

import { WalkInProductCatalog } from '@/components/admin/commerce/WalkInProductCatalog';
import { WalkInSaleCart } from '@/components/admin/commerce/WalkInSaleCart';
import {
  WalkInSalePayment,
  type WalkInSalePaymentValues,
} from '@/components/admin/commerce/WalkInSalePayment';
import type {
  WalkInCartLine,
  WalkInCatalogItem,
} from '@/data/commerce/walk-in-sales';
import { formatPhp } from '@/lib/commerce';
import { useEffect, useRef, type ReactNode } from 'react';

export function WalkInSaleSections({
  branchId,
  catalogFailed,
  products,
  cart,
  cartQuantities,
  totalMinor,
  discountTotal,
  couponInput,
  paymentFooter,
  catalogBusy,
  busy,
  onAdd,
  onQuantityChange,
  onRemove,
  onAssignUnit,
  payment,
  onPaymentChange,
  cashTenderedMinor,
  cashIsShort,
  changeMinor,
}: {
  branchId: string;
  catalogFailed: boolean;
  products: WalkInCatalogItem[];
  cart: WalkInCartLine[];
  cartQuantities: Map<string, number>;
  totalMinor: number;
  discountTotal: number;
  couponInput: ReactNode;
  paymentFooter: ReactNode;
  catalogBusy: boolean;
  busy: boolean;
  onAdd: (product: WalkInCatalogItem) => void;
  onQuantityChange: (variantId: string, quantity: number) => void;
  onRemove: (variantId: string) => void;
  onAssignUnit: (variantId: string, slot: number, unitId: string) => void;
  payment: WalkInSalePaymentValues;
  onPaymentChange: (values: WalkInSalePaymentValues) => void;
  cashTenderedMinor: number | null;
  cashIsShort: boolean;
  changeMinor: number | null;
}) {
  const checkout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = checkout.current;
    if (!panel) return;
    const update = () => {
      panel.classList.toggle('lg:sticky', panel.offsetHeight + 112 <= window.innerHeight);
    };
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(21rem,2fr)]">
      {cart.length > 0 && (
        <button type="button" className="sticky top-16 z-20 flex justify-between rounded-lg border bg-card px-3 py-2 text-sm font-semibold lg:hidden"
          onClick={() => {
            checkout.current?.focus({ preventScroll: true });
            checkout.current?.scrollIntoView({ block: 'start' });
          }}>
          <span>View current sale</span>
          <span>{formatPhp(totalMinor)}</span>
        </button>
      )}
      <WalkInProductCatalog
        key={branchId}
        hasItems={cart.length > 0}
        loading={catalogBusy}
        failed={catalogFailed}
        products={products}
        cartQuantities={cartQuantities}
        disabled={catalogBusy || busy || catalogFailed}
        onAdd={onAdd}
      />
      <div ref={checkout} tabIndex={-1} className="top-20 scroll-mt-32 min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-4 [overflow-wrap:anywhere]">
        <WalkInSaleCart
          couponInput={couponInput}
          products={products}
          cart={cart}
          totalMinor={totalMinor}
          discountTotal={discountTotal}
          disabled={busy || catalogBusy}
          onQuantityChange={onQuantityChange}
          onRemove={onRemove}
          onAssignUnit={onAssignUnit}
        />
        <WalkInSalePayment
          values={payment}
          footer={paymentFooter}
          onChange={onPaymentChange}
          totalMinor={totalMinor}
          cashTenderedMinor={cashTenderedMinor}
          cashIsShort={cashIsShort}
          changeMinor={changeMinor}
          disabled={busy}
        />
      </div>
    </div>
  );
}
