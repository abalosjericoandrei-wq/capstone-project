"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { DeliveryDestination } from "@/components/checkout/DeliveryDestination";
import type { useDeliveryQuote } from "@/components/checkout/useDeliveryQuote";
import { formatPhp } from "@/lib/commerce";
import { Button } from "@/components/ui/Button";
import { CheckoutPolicyFields } from "@/components/checkout/CheckoutPolicyFields";
import { CreditCard, FileImage, UserRound } from "lucide-react";
import {
  PhilippineAddressFields,
  type PhilippineAddressValues,
} from "@/components/admin/commerce/PhilippineAddressFields";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CustomerPhoneVerification } from "@/components/auth/CustomerPhoneVerification";
import type { CheckoutOptions } from "@/data/commerce/checkout-options";
import type {
  Fulfillment,
} from "@/types/commerce-tables";

interface CheckoutFieldsProps extends Omit<
  CheckoutOptions,
  'policyVersions' | 'customerPhoneNumber' | 'customerPhoneVerified' | 'initialAddress'
> {
  fieldErrors?: Record<string, string[]>;
  initialCustomerName: string;
  address: PhilippineAddressValues;
  onAddressEdits: Dispatch<SetStateAction<Partial<PhilippineAddressValues>>>;
  delivery: ReturnType<typeof useDeliveryQuote>;
  initialPhoneNumber: string | null;
  initialVerifiedPhoneNumber: string | null;
  fulfillment: Fulfillment;
  paymentMethod: 'cash' | 'online' | 'home_credit' | 'store_card';
  selectedMethod: string;
  paymentMethods: { value: string; label: string }[];
  branchId: string;
  paymentRecipientId: string;
  homeCreditAvailable: boolean;
  canPayReservation: boolean;
  paymentTiming: 'reservation' | 'full';
  onPaymentTimingChange: (value: 'reservation' | 'full') => void;
  cashUnavailable: boolean;
  hasEbike: boolean;
  onFulfillmentChange: (value: Fulfillment) => void;
  onPaymentMethodChange: (value: string) => void;
  onPaymentRecipientChange: (value: string) => void;
  onIdentityFilesChange: (files: File[]) => void;
  onPhoneVerificationChange: (verified: boolean) => void;
  policiesAccepted: boolean;
  onPoliciesAcceptedChange: (accepted: boolean) => void;
}

export function CheckoutFields(props: CheckoutFieldsProps) {
  const errorFor = (name: string) => props.fieldErrors?.[name]?.join(" ");
  const [customerName, setCustomerName] = useState<string>();
  const { address, delivery } = props;
  const latestAddress = useRef(address);
  const autoStreet = useRef('');
  useEffect(() => { latestAddress.current = address; }, [address]);

  function changeAddress(next: PhilippineAddressValues) {
    latestAddress.current = next;
    const edits: Partial<PhilippineAddressValues> = {};
    for (const field of ['addressLine1', 'postalCode'] as const) {
      if (next[field] !== address[field]) edits[field] = next[field];
    }
    // Region names and codes must stay consistent when a region changes.
    const regionFields = ['province', 'city', 'barangay', 'provinceCode', 'cityCode', 'barangayCode'] as const;
    if (regionFields.some((field) => next[field] !== address[field])) {
      for (const field of regionFields) edits[field] = next[field];
    }
    props.onAddressEdits((current) => ({ ...current, ...edits }));
  }
  const selectedPaymentAccount = props.paymentRecipients.find((recipient) => recipient.id === props.paymentRecipientId);
  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Your information</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            name="customerName"
            value={customerName ?? props.initialCustomerName}
            onChange={(event) => setCustomerName(event.target.value)}
            error={errorFor("customerName")}
            label="Full name"
            autoComplete="name"
            required
            leadingIcon={<UserRound className="h-4 w-4" />}
          />
          <CustomerPhoneVerification
            fieldError={errorFor("contactNumber")}
            initialPhoneNumber={props.initialPhoneNumber}
            initialVerifiedPhoneNumber={props.initialVerifiedPhoneNumber}
            verificationEnabled={props.phoneVerificationRequired}
            required
            helperText={props.phoneVerificationRequired
              ? "Verify your mobile number to place your order."
              : "Staff will manually verify this number before confirming your order."}
            onVerificationChange={props.onPhoneVerificationChange}
          />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Fulfillment</h2>
        <Select
          label="How would you like to receive your order?"
          error={errorFor("fulfillment")}
          value={props.fulfillment}
          onValueChange={(value) =>
            props.onFulfillmentChange(value as Fulfillment)
          }
        >
          <option value="pickup">Pick up at store</option>
          <option value="delivery">Delivery</option>
        </Select>
        {props.fulfillment === "pickup" ? (
          <Select
            label="Pickup branch"
            error={errorFor("branchId")}
            value={props.branchId}
            disabled
            helperText="Pickup uses the branch selected for your cart items."
            required
          >
            <option value="">Select a branch</option>
            {props.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
        ) : (
          <div className="space-y-3">
            {delivery.loading && <p role="status" className="text-sm">Calculating delivery fee…</p>}
            {delivery.error && <p role="alert" className="text-sm text-destructive">{delivery.error}</p>}
            {delivery.quote && !delivery.loading && !delivery.error && (
              <div role="status" className="rounded-lg border p-3 text-sm">
                {delivery.quote.gatewayName && delivery.quote.distanceKm !== null ? (
                  <>
                    <p className="font-medium">Nearest border gateway: {delivery.quote.gatewayName}</p>
                    <p>{delivery.quote.distanceKm.toFixed(2)} km {delivery.quote.estimated ? '(estimated, route unavailable)' : 'via non-expressway route'}</p>
                    <p>Base {formatPhp(delivery.quote.baseMinor)} + Distance {formatPhp(delivery.quote.distanceMinor)}</p>
                  </>
                ) : <p>Cavite delivery · {formatPhp(delivery.quote.feeMinor)}</p>}
              </div>
            )}
            {!delivery.loading && (delivery.error || delivery.quote) && (
              <Button type="button" size="sm" variant="outline" onClick={delivery.retry}>Refresh delivery quote</Button>
            )}
            {!delivery.quote && !delivery.loading && !delivery.error && (
              <p className="text-sm text-muted-foreground">Choose Cavite or place a delivery pin to calculate the fee.</p>
            )}
          </div>
        )}
      </section>

        <section aria-label="Address" className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
          <PhilippineAddressFields
            values={address}
            fieldErrors={props.fieldErrors}
            onChange={changeAddress}
            onCurrentLocation={delivery.selectPin}
            disabled={false}
            required
          />
          {props.fulfillment === 'delivery' && (
            <DeliveryDestination delivery={delivery} onAddressResolved={(pin, { streetAddress, ...location }) => {
              const currentStreet = latestAddress.current.addressLine1;
              const useAutoStreet = Boolean(streetAddress) && (!currentStreet.trim() || currentStreet === autoStreet.current);
              if (useAutoStreet) autoStreet.current = streetAddress;
              props.onAddressEdits((current) => ({
                ...current, ...location, ...(useAutoStreet ? { addressLine1: streetAddress } : {}),
              }));
              delivery.selectPin(pin, { ...latestAddress.current, ...location });
            }} />
          )}
          {(
            [
              ["addressLine1", address.addressLine1],
              ["province", address.province],
              ["city", address.city],
              ["barangay", address.barangay],
              ["postalCode", address.postalCode],
              ["provinceCode", address.provinceCode ?? ""],
              ["cityCode", address.cityCode ?? ""],
              ["barangayCode", address.barangayCode ?? ""],
            ] as const
          ).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
        </section>

      <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Payment</h2>
        <Select
          label="Payment method"
          error={errorFor("paymentMethod")}
          value={props.selectedMethod}
          onValueChange={props.onPaymentMethodChange}
        >
          <option value="cash" disabled={props.cashUnavailable}>
            Cash
            {props.cashUnavailable
              ? " (unavailable for pickup reservations)"
              : ""}
          </option>
          {props.paymentMethods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          {props.homeCreditAvailable && <option value="home_credit">Home Credit (store pickup)</option>}
        </Select>
        {props.cashUnavailable && (
          <p className="text-sm text-muted-foreground">
            Cash is unavailable for pickup orders with an e-bike reservation
            fee. Choose another available payment method.
          </p>
        )}
        {props.paymentMethod === "home_credit" && (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">
            Apply for Home Credit and pay any downpayment in person at your pickup branch.
          </p>
        )}
        {props.paymentMethod === "store_card" && (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">
            Pay by card at the pickup branch’s POS terminal.
          </p>
        )}
        {props.fulfillment === "delivery" && props.paymentMethod === "online" && (
          <p className="text-sm text-muted-foreground">Online payment for delivery orders must be paid in full.</p>
        )}
        {props.canPayReservation && (
          <Select
            label="Amount to pay online"
            error={errorFor("paymentTiming")}
            value={props.paymentTiming}
            onValueChange={(value) => props.onPaymentTimingChange(value === 'full' ? 'full' : 'reservation')}
          >
            <option value="reservation">Pay reservation fee</option>
            <option value="full">Pay in full</option>
          </Select>
        )}
        {selectedPaymentAccount && (
          <div className="min-w-0 space-y-3">
            {props.paymentRecipients.length > 1 && (
              <Select
                label="Payment account"
                error={errorFor("paymentRecipientId") ?? errorFor("paymentProvider")}
                leadingIcon={<CreditCard className="h-4 w-4" />}
                value={props.paymentRecipientId}
                onValueChange={props.onPaymentRecipientChange}
              >
                {props.paymentRecipients.map((recipient) => (
                  <option key={recipient.id} value={recipient.id}>{recipient.recipientName}</option>
                ))}
              </Select>
            )}
            <div className="space-y-1 text-sm text-muted-foreground">
              <p className="break-words"><strong>Account name</strong> {selectedPaymentAccount.recipientName}</p>
              <p className="break-words"><strong>Account number</strong> {selectedPaymentAccount.accountNumber}</p>
              {selectedPaymentAccount.instructions && (
                <p className="whitespace-pre-line break-words">{selectedPaymentAccount.instructions}</p>
              )}
            </div>
          </div>
        )}
        {props.hasEbike && (
          <Input
            label="Valid ID document(s)"
            error={errorFor("documents")}
            type="file"
            multiple
            required
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) =>
              props.onIdentityFilesChange(Array.from(event.target.files ?? []))
            }
            helperText="Required for e-bike orders. Upload at least one ID image, up to 5 files."
            leadingIcon={<FileImage className="h-4 w-4" />}
          />
        )}
      </section>

      <CheckoutPolicyFields
        fieldErrors={props.fieldErrors}
        legalPolicies={props.legalPolicies}
        accepted={props.policiesAccepted}
        onAcceptedChange={props.onPoliciesAcceptedChange}
      />
    </div>
  );
}
