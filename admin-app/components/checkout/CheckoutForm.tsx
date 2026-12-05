'use client';

import { useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { useCart } from '@/components/cart/CartProvider';
import { useCheckoutSubmission } from '@/components/checkout/useCheckoutSubmission';
import { useDeliveryQuote } from '@/components/checkout/useDeliveryQuote';
import { useCheckoutPricing } from '@/components/checkout/useCheckoutPricing';
import { CheckoutAuthNotice } from '@/components/checkout/CheckoutAuthNotice';
import { CheckoutEmptyCart } from '@/components/checkout/CheckoutEmptyCart';
import { CheckoutFormLayout } from '@/components/checkout/CheckoutFormLayout';
import type { PhilippineAddressValues } from '@/components/admin/commerce/PhilippineAddressFields';
import { CheckoutFields } from '@/components/checkout/CheckoutFields';
import { CheckoutOrderSummary } from '@/components/checkout/CheckoutOrderSummary';
import { DiscountCodeInput } from '@/components/commerce/DiscountCodeInput';
import { useCheckoutPolicyConsent } from '@/components/checkout/useCheckoutPolicyConsent';
import type { CheckoutSelfie } from '@/data/commerce/documents-client';
import type { CheckoutOptions } from '@/data/commerce/checkout-options';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { Fulfillment } from '@/types/commerce-tables';

function methodKey(account: CheckoutOptions['paymentRecipients'][number]) {
  return (account.provider === 'card' ? 'pos:' : 'online:') + account.paymentMethodName.trim().toLowerCase();
}

export function CheckoutForm({
  branches,
  paymentRecipients,
  policyVersions,
  legalPolicies,
  phoneVerificationRequired,
  customerPhoneNumber,
  customerPhoneVerified,
  initialCustomerName,
  initialAddress,
}: CheckoutOptions & { initialCustomerName: string; initialAddress: PhilippineAddressValues }) {
  const { user } = useAuth();
  const { items, error: cartError, clear } = useCart();
  const [fulfillment, setFulfillment] = useState<Fulfillment>('pickup');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('cash');
  const [paymentTiming, setPaymentTiming] = useState<'reservation' | 'full'>('reservation');
  const [paymentRecipientId, setPaymentRecipientId] = useState(
    paymentRecipients[0]?.id ?? ''
  );
  const [phoneVerificationReady, setPhoneVerificationReady] = useState(!phoneVerificationRequired || customerPhoneVerified);
  const [addressEdits, setAddressEdits] = useState<Partial<PhilippineAddressValues>>({});
  const address = { ...initialAddress, ...addressEdits };
  const delivery = useDeliveryQuote(user?.id ?? '', fulfillment === 'delivery', address, items.map(({ variantId }) => variantId));
  const [showIdentityErrors, setShowIdentityErrors] = useState(false);
  const [identityFiles, setIdentityFiles] = useState<File[]>([]);
  const [identitySelfie, setIdentitySelfie] = useState<CheckoutSelfie | null>(null);
  const policyConsent = useCheckoutPolicyConsent(policyVersions);
  const firstCartBranchId = items[0]?.branchId;
  const activeBranchId =
    firstCartBranchId &&
    items.every((item) => item.branchId === firstCartBranchId) &&
    branches.some((branch) => branch.id === firstCartBranchId)
      ? firstCartBranchId
      : '';
  const branchError = items.length && !activeBranchId
    ? 'Your cart must contain items from one available branch. Remove items from other branches or replace the cart from a product page.'
    : null;

  const {
    cartItems,
    allVariantsLoaded,
    hasEbike,
    subtotal,
    discountTotal,
    reservationAmount,
    total,
    stockAvailable,
    activePreview,
    onApplied,
    onCleared,
    cartSignature,
    couponError,
    catalogError,
    loadingCart,
    deliveryFee,
  } = useCheckoutPricing({
    items,
    fulfillment,
    branchId: activeBranchId,
    branches: branches.filter(({ id }) => id === activeBranchId),
    deliveryFee: fulfillment === 'delivery' ? delivery.quote?.feeMinor ?? 0 : 0,
    });
  const cashUnavailable = fulfillment === 'pickup' && reservationAmount > 0;
  const homeCreditAvailable = hasEbike && fulfillment === 'pickup';
  const accountsByMethod = new Map<string, typeof paymentRecipients>();
  for (const account of paymentRecipients) {
    if (account.provider === 'card' && fulfillment !== 'pickup') continue;
    const key = methodKey(account);
    const accounts = accountsByMethod.get(key) ?? [];
    accounts.push(account);
    accountsByMethod.set(key, accounts);
  }
  const paymentMethods = [...accountsByMethod].map(([value, [account]]) => ({
    value,
    label: account.paymentMethodName + (account.provider === 'card' ? ' (store pickup)' : ''),
  }));
  const chooseMethod = selectedPaymentMethod === 'cash' ? !cashUnavailable
    : selectedPaymentMethod === 'home_credit' ? homeCreditAvailable
      : accountsByMethod.has(selectedPaymentMethod);
  const selectedMethod = chooseMethod ? selectedPaymentMethod
    : !cashUnavailable ? 'cash' : paymentMethods[0]?.value ?? 'home_credit';
  const methodAccounts = accountsByMethod.get(selectedMethod) ?? [];
  const activeRecipient = methodAccounts.find((recipient) => recipient.id === paymentRecipientId) ?? methodAccounts[0];
  const paymentMethod = selectedMethod === 'cash' || selectedMethod === 'home_credit' ? selectedMethod
    : activeRecipient?.provider === 'card' ? 'store_card' : 'online';
  const canPayReservation = paymentMethod === 'online' && fulfillment === 'pickup' && reservationAmount > 0;
  const onlineTiming = paymentMethod === 'online' ? (canPayReservation ? paymentTiming : 'full') : null;
  const reservationDue = onlineTiming === 'reservation' ? reservationAmount : 0;
  const paymentAvailable = paymentMethod === 'cash' ? !cashUnavailable
    : paymentMethod === 'home_credit' ? homeCreditAvailable : Boolean(activeRecipient);
  const onlineDue = paymentMethod === 'online' ? reservationDue || total : 0;
  const { busy, error, submissionError, fieldErrors, retryable, submit } = useCheckoutSubmission(clear);

  function getCheckoutError() {
    if (branchError) return branchError;
    if (!phoneVerificationReady) return 'Verify this contact number before placing your order.';
    if (loadingCart || catalogError || !allVariantsLoaded) return catalogError ?? 'Some cart items are no longer available.';
    if (fulfillment === 'delivery' && !delivery.pinConfirmed) return 'Confirm your delivery pin before placing your order.';
    if (fulfillment === 'delivery' && (!delivery.quote?.id || !delivery.quote.expiresAt || delivery.loading || delivery.error || Date.parse(delivery.quote.expiresAt) <= Date.now())) {
      return 'Get a current delivery quote before placing your order.';
    }
    if (!stockAvailable) return 'The selected fulfillment option does not have enough stock for this cart.';
    if (!paymentAvailable) return 'Choose an active payment account for the selected payment method.';
    if (hasEbike && !identityFiles.length) return 'Scan or upload a valid ID for your e-bike order.';
    if (hasEbike && !identitySelfie) return 'Complete the live selfie step before placing your order.';
    return policyConsent.error;
  }

  function validateIdentity() {
    if (!hasEbike || (identityFiles.length > 0 && identitySelfie)) return true;
    setShowIdentityErrors(true);
    const card = document.getElementById('checkout-identity-heading')?.closest('section');
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    return false;
  }

  function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateIdentity() || !user || !items.length || !activeBranchId) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const text = (name: string) => String(formData.get(name) ?? '').trim();
    void submit({
      form,
      customerId: user.id,
      identityFiles,
      identitySelfie,
      hasEbike,
      getCheckoutError,
      payload: {
        customerName: text('customerName'),
        contactNumber: String(formData.get('contactNumber') ?? ''),
        fulfillment,
        branchId: fulfillment === 'pickup' ? activeBranchId : null,
        deliveryQuoteId: fulfillment === 'delivery' ? delivery.quote?.id ?? null : null,
        addressLine1: text('addressLine1') || null,
        provinceCode: text('provinceCode') || undefined,
        cityCode: text('cityCode') || undefined,
        barangayCode: text('barangayCode') || undefined,
        barangay: text('barangay') || null,
        city: text('city') || null,
        province: text('province') || null,
        postalCode: text('postalCode') || null,
        paymentMethod,
        paymentProvider: activeRecipient?.provider ?? null,
        paymentRecipientId: activeRecipient?.id ?? null,
        paymentTiming: onlineTiming,
        termsAccepted: policyConsent.accepted,
        termsVersion: policyConsent.versions.terms,
        returnPolicyVersion: policyConsent.versions['return-policy'],
        privacyAccepted: policyConsent.accepted,
        privacyVersion: policyConsent.versions.privacy,
        items: items.map((item) => ({ variantId: item.variantId, quantity: item.quantity, branchId: activeBranchId })),
        couponCode: activePreview?.code ?? null,
      },
    });
  }

  if (!items.length) {
    return <CheckoutEmptyCart cartError={cartError} />;
  }

  if (!user) return <CheckoutAuthNotice needsSignIn />;
  if (!hasPermission(user, PERMISSIONS.storefrontAccess)) {
    return <CheckoutAuthNotice needsSignIn={false} />;
  }

  return (
    <CheckoutFormLayout
      onSubmit={submitOrder}
      cartError={cartError ?? branchError}
      catalogError={catalogError}
      error={error}
      fields={
        <CheckoutFields
          branches={branches}
          fieldErrors={fieldErrors}
          phoneVerificationRequired={phoneVerificationRequired}
          paymentRecipients={methodAccounts}
          fulfillment={fulfillment}
          paymentMethod={paymentMethod}
          paymentRecipientId={activeRecipient?.id ?? ''}
          selectedMethod={selectedMethod}
          paymentMethods={paymentMethods}
          branchId={activeBranchId}
          homeCreditAvailable={homeCreditAvailable}
          canPayReservation={canPayReservation}
          paymentTiming={paymentTiming}
          onPaymentTimingChange={setPaymentTiming}
          cashUnavailable={cashUnavailable}
          initialCustomerName={initialCustomerName}
          address={address}
          onAddressEdits={setAddressEdits}
          delivery={delivery}
          initialPhoneNumber={customerPhoneNumber}
          initialVerifiedPhoneNumber={
            customerPhoneVerified ? customerPhoneNumber : null
          }
          hasEbike={hasEbike}
          onFulfillmentChange={setFulfillment}
          onPaymentMethodChange={setSelectedPaymentMethod}
          onPaymentRecipientChange={setPaymentRecipientId}
          identityFiles={identityFiles}
          showIdentityErrors={showIdentityErrors}
          identitySelfie={identitySelfie}
          onIdentitySelfieChange={setIdentitySelfie}
          onIdentityFilesChange={setIdentityFiles}
          onPhoneVerificationChange={setPhoneVerificationReady}
          legalPolicies={legalPolicies}
          policiesAccepted={policyConsent.accepted}
          onPoliciesAcceptedChange={policyConsent.onAcceptedChange}
        />
      }
      summary={
        <CheckoutOrderSummary
          onPlaceOrder={(event) => { if (!validateIdentity()) event.preventDefault(); }}
          couponInput={
            <DiscountCodeInput
              key={cartSignature}
              fieldError={fieldErrors?.couponCode?.join(" ") ?? couponError}
              channel="storefront"
              appliedCode={activePreview?.code}
              items={items.map(({ variantId, quantity }) => ({ variantId, quantity }))}
              disabled={busy || loadingCart || !allVariantsLoaded}
              onApplied={onApplied}
              onCleared={onCleared}
            />
          }
          items={cartItems}
          itemsError={fieldErrors?.items?.join(" ")}
          retryable={retryable}
          submissionError={submissionError}
          subtotal={subtotal}
          discountTotal={discountTotal}
          deliveryFee={deliveryFee}
          total={total}
          reservationDue={reservationDue}
          fulfillment={fulfillment}
          paymentMethod={paymentMethod}
          onlineDue={onlineDue}
          stockAvailable={stockAvailable}
          paymentAvailable={paymentAvailable}
          allVariantsLoaded={allVariantsLoaded}
          deliveryPinConfirmed={fulfillment !== 'delivery' || delivery.pinConfirmed}
          deliveryOrderReady={fulfillment !== 'delivery' || Boolean(delivery.quote?.id)}
          deliveryQuoteReady={fulfillment !== 'delivery' || Boolean(delivery.quote && !delivery.loading && !delivery.error)}
          loading={loadingCart || Boolean(catalogError)}
          busy={busy}
          phoneVerificationReady={phoneVerificationReady}
        />
      }
    />
  );
}
