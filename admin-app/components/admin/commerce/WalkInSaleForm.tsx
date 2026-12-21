'use client';

import Link from 'next/link';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  applyWalkInDiscountQuote,
  getWalkInCartPricing,
  walkInUnitsComplete,
  type WalkInBranchOption,
  type WalkInCartLine,
  type WalkInCatalogItem,
} from '@/data/commerce/walk-in-sales';
import {
  walkInCatalogQueryOptions,
  WalkInCatalogQueryError,
} from '@/data/commerce/walk-in-sales-client';
import { WalkInSaleSections } from '@/components/admin/commerce/WalkInSaleSections';
import { useWalkInSaleSubmission } from '@/components/admin/commerce/useWalkInSaleSubmission';
import { WalkInSaleActions } from '@/components/admin/commerce/WalkInSaleActions';
import { WalkInSaleCustomerDetails } from '@/components/admin/commerce/WalkInSaleCustomerDetails';
import { DiscountCodeInput } from '@/components/commerce/DiscountCodeInput';
import { useDiscountQuote } from '@/components/commerce/useDiscountQuote';
import type { WalkInSalePaymentValues } from '@/components/admin/commerce/WalkInSalePayment';
import type { PhilippineAddressValues } from '@/components/admin/commerce/PhilippineAddressFields';
import { homeCreditProcessingSchema } from '@/lib/validations/home-credit-processing';
import { parsePhpAmount } from '@/lib/commerce';

export function WalkInSaleForm({
  branches,
  initialBranchId,
  userId,
  canChooseBranch,
}: {
  branches: WalkInBranchOption[];
  initialBranchId: string;
  userId: string;
  canChooseBranch: boolean;
}) {
  const queryClient = useQueryClient();
  const { busy, error, clearError, submit } = useWalkInSaleSubmission();
  const [branchId, setBranchId] = useState(initialBranchId);
  const catalogQuery = useQuery({
    ...walkInCatalogQueryOptions(userId, branchId),
    enabled: Boolean(branchId),
  });
  const catalog = catalogQuery.data ?? [];
  const catalogBusy = useIsFetching({ queryKey: ['commerce', 'walk-in-catalog', userId] }) > 0
    || Boolean(branchId && !catalogQuery.data && catalogQuery.isPending);
  const [cart, setCart] = useState<WalkInCartLine[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState<PhilippineAddressValues>({
    addressLine1: '',
    barangay: '',
    city: '',
    province: '',
    postalCode: '',
  });
  const [payment, setPayment] = useState<WalkInSalePaymentValues>({
    paymentMethod: 'cash',
    paymentProvider: 'gcash',
    paymentReference: '',
    cashTendered: '',
    homeCreditDetails: {
      accountNo: '',
      downpayment: '',
      termsMonths: '',
      monthlyPayment: '',
    },
  });
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const cartSignature = JSON.stringify({
    phone: contactNumber.trim(),
    items: cart.map(({ variantId, quantity }) => [variantId, quantity]),
  });
  const { activePreview, onApplied, onCleared } = useDiscountQuote(cartSignature);
  const displayCatalog = applyWalkInDiscountQuote(catalog, activePreview?.rows ?? []);
  const { cartQuantities, totalMinor, discountTotal, hasUnavailableItems } =
    getWalkInCartPricing(cart, displayCatalog);
  const cashTenderedMinor = parsePhpAmount(payment.cashTendered);
  const cashIsShort = payment.paymentMethod === 'cash' &&
    (cashTenderedMinor === null || cashTenderedMinor < totalMinor);

  const changeBranch = async (nextBranchId: string) => {
    if (!nextBranchId || nextBranchId === branchId) return;
    setCatalogError(null);
    clearError();
    onCleared();
    try {
      await queryClient.fetchQuery(walkInCatalogQueryOptions(userId, nextBranchId));
      setBranchId(nextBranchId);
      setCart((current) => current.map(({ variantId, quantity }) => ({ variantId, quantity })));
    } catch (actionError) {
      if (actionError instanceof WalkInCatalogQueryError) {
        setCatalogError(actionError.message);
      } else {
        console.error('Could not load walk-in branch stock.', actionError);
        setCatalogError('Branch stock could not be loaded. Please try again.');
      }
    }
  };

  const addToCart = (product: WalkInCatalogItem) => {
    onCleared();
    setCart((current) => {
      const existing = current.find(
        (line) => line.variantId === product.variant_id
      );
      if (existing) {
        if (existing.quantity >= product.stock || existing.quantity >= 99) {
          return current;
        }
        return current.map((line) =>
          line.variantId === product.variant_id
            ? { ...line, quantity: line.quantity + 1 }
            : line
        );
      }
      return product.stock > 0
        ? [...current, { variantId: product.variant_id, quantity: 1 }]
        : current;
    });
  };

  const updateQuantity = (variantId: string, quantity: number) => {
    onCleared();
    setCart((current) =>
      current.map((line) =>
        line.variantId === variantId ? { ...line, quantity, unitIds: line.unitIds?.slice(0, quantity) } : line
      )
    );
  };

  const removeFromCart = (variantId: string) => {
    onCleared();
    setCart((current) => current.filter((line) => line.variantId !== variantId));
  };

  const assignUnit = (variantId: string, slot: number, unitId: string) => {
    clearError();
    setCart((current) => {
      if (unitId && current.some((line) => line.unitIds?.some((id, index) =>
        id === unitId && (line.variantId !== variantId || index !== slot),
      ))) return current;
      return current.map((line) => line.variantId !== variantId ? line : {
        ...line,
        unitIds: Array.from({ length: line.quantity }, (_, index) =>
          index === slot ? unitId || null : line.unitIds?.[index] ?? null),
      });
    });
  };

  function getBlockingReason() {
    if (!branchId) return 'Select a selling branch before completing the sale.';
    if (catalogQuery.isError) return 'Reload branch stock before completing the sale.';
    if (catalogBusy) return 'Wait for branch stock to finish loading.';
    if (!cart.length) return 'Add at least one product to the sale.';
    if (cart.length > 30) return 'Limit this sale to 30 different variants.';
    if (hasUnavailableItems) return 'Adjust or remove items that are unavailable at this branch.';
    if (!walkInUnitsComplete(cart, catalog)) return 'Assign an available physical unit for every e-bike in the current sale.';
    if (customerName.trim().length < 2 || contactNumber.length < 7) {
      return 'Enter the customer name and a 7–11 digit contact number.';
    }
    if (cashIsShort) return 'Enter cash tendered that covers the sale total.';
    if (payment.paymentMethod === 'online' && !payment.paymentReference.trim()) {
      return 'Enter the online payment reference.';
    }
    if (payment.paymentMethod === 'home_credit') {
      const financing = homeCreditProcessingSchema.safeParse(payment.homeCreditDetails);
      if (!financing.success) return 'Complete the Home Credit agreement with valid details.';
      if (financing.data.downpayment > totalMinor) return 'Downpayment cannot exceed the sale total.';
      if (financing.data.downpayment < totalMinor && !financing.data.monthlyPayment) {
        return 'Enter a monthly payment greater than zero for a financed balance.';
      }
    }
    return null;
  }
  const blockingReason = getBlockingReason();

  function submitSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    void submit({
      customerName,
      contactNumber,
      branchId,
      paymentMethod: payment.paymentMethod,
      paymentProvider:
        payment.paymentMethod === 'online' ? payment.paymentProvider : null,
      paymentReference:
        payment.paymentMethod === 'online' ? payment.paymentReference : null,
      cashTenderedMinor:
        payment.paymentMethod === 'cash' ? cashTenderedMinor : null,
      addressLine1: address.addressLine1.trim() || null,
      barangay: address.barangay.trim() || null,
      city: address.city.trim() || null,
      province: address.province.trim() || null,
      postalCode: address.postalCode.trim() || null,
      homeCreditDetails:
        payment.paymentMethod === 'home_credit'
          ? payment.homeCreditDetails
          : null,
      items: cart.map(({ variantId, quantity, unitIds }) => ({
        variantId, quantity, unitIds: (unitIds ?? []).filter((id) => id !== null),
      })),
      couponCode: activePreview?.code ?? null,
    }, totalMinor, blockingReason, markSaved);
  }

  const changeMinor = payment.paymentMethod === 'cash' && cashTenderedMinor !== null
    ? cashTenderedMinor - totalMinor
    : null;

  return (
    <form data-admin-edit className="space-y-4" onSubmit={submitSale}>
      <span hidden data-admin-edit-value={JSON.stringify(cart)} />
      <WalkInSaleCustomerDetails
        branches={branches}
        fieldErrors={error?.fieldErrors}
        branchId={branchId}
        canChooseBranch={canChooseBranch}
        customerName={customerName}
        contactNumber={contactNumber}
        address={address}
        disabled={catalogBusy || busy}
        onBranchChange={(id) => void changeBranch(id)}
        onCustomerNameChange={setCustomerName}
        onContactNumberChange={(value) => {
          setContactNumber(value);
          onCleared();
        }}
        onAddressChange={(value) => { setAddress(value); clearError(); }}
      />

      {(catalogError || catalogQuery.isError) && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
          {catalogError ?? 'Branch stock could not be loaded.'}
          {catalogQuery.isError && <button type="button" className="ml-2 underline" onClick={() => void catalogQuery.refetch()}>Try again</button>}
        </p>
      )}
      {branchId ? (
        <WalkInSaleSections
          branchId={branchId}
          catalogFailed={catalogQuery.isError}
          products={displayCatalog}
          cart={cart}
          cartQuantities={cartQuantities}
          totalMinor={totalMinor}
          discountTotal={discountTotal}
          couponInput={
            <DiscountCodeInput
              key={cartSignature}
              channel="walk_in"
              appliedCode={activePreview?.code}
              fieldError={error?.fieldErrors?.couponCode?.join(" ")}
              phone={contactNumber}
              items={cart.map(({ variantId, quantity }) => ({ variantId, quantity }))}
              disabled={busy || catalogBusy || !cart.length}
              onApplied={onApplied}
              onCleared={onCleared}
            />
          }
          catalogBusy={catalogBusy}
          busy={busy}
          onAdd={addToCart}
          onQuantityChange={updateQuantity}
          onRemove={removeFromCart}
          onAssignUnit={assignUnit}
          payment={payment}
          paymentFooter={<WalkInSaleActions busy={busy} blockingReason={blockingReason} error={error} />}
          onPaymentChange={setPayment}
          cashTenderedMinor={cashTenderedMinor}
          cashIsShort={cashIsShort}
          changeMinor={changeMinor}
        />
      ) : (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground" role="status">
          {catalogBusy
            ? 'Loading stock for the selected branch…'
            : 'Select a selling branch to load its stock and begin the sale.'}
          {" "}<Link prefetch={false} href="/admin/orders" className="underline underline-offset-2">Cancel sale</Link>
        </p>
      )}

    </form>
  );
}
