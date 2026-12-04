"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { DeliveryDestination } from "@/components/checkout/DeliveryDestination";
import type { useDeliveryQuote } from "@/components/checkout/useDeliveryQuote";
import { formatPhp } from "@/lib/commerce";
import { Button } from "@/components/ui/Button";
import { CheckoutIdentityDocuments } from "@/components/checkout/CheckoutIdentityDocuments";
import { CheckoutPaymentFields, type CheckoutPaymentFieldsProps } from "@/components/checkout/CheckoutPaymentFields";
import { mergeCheckoutIdAddress } from "@/data/commerce/checkout-id-address";
import { findPhilippinePostalCode } from "@/data/philippine-postal-code";
import { CheckoutPolicyFields } from "@/components/checkout/CheckoutPolicyFields";
import { UserRound } from "lucide-react";
import {
  PhilippineAddressFields,
  type PhilippineAddressValues,
} from "@/components/admin/commerce/PhilippineAddressFields";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CustomerPhoneVerification } from "@/components/auth/CustomerPhoneVerification";
import type { CheckoutSelfie } from "@/data/commerce/documents-client";
import type { CheckoutOptions } from "@/data/commerce/checkout-options";
import type { Fulfillment } from "@/types/commerce-tables";

interface CheckoutFieldsProps extends Omit<
  CheckoutOptions,
  | "policyVersions"
  | "customerPhoneNumber"
  | "customerPhoneVerified"
  | "initialAddress"
>, CheckoutPaymentFieldsProps {
  initialCustomerName: string;
  address: PhilippineAddressValues;
  onAddressEdits: Dispatch<SetStateAction<Partial<PhilippineAddressValues>>>;
  delivery: ReturnType<typeof useDeliveryQuote>;
  initialPhoneNumber: string | null;
  initialVerifiedPhoneNumber: string | null;
  fulfillment: Fulfillment;
  branchId: string;
  hasEbike: boolean;
  onFulfillmentChange: (value: Fulfillment) => void;
  identityFiles: File[];
  showIdentityErrors: boolean;
  identitySelfie: CheckoutSelfie | null;
  onIdentitySelfieChange: (selfie: CheckoutSelfie | null) => void;
  onIdentityFilesChange: (files: File[]) => void;
  onPhoneVerificationChange: (verified: boolean) => void;
  policiesAccepted: boolean;
  onPoliciesAcceptedChange: (accepted: boolean) => void;
}

export function CheckoutFields(props: CheckoutFieldsProps) {
  const errorFor = (name: string) => props.fieldErrors?.[name]?.join(" ");
  const [customerName, setCustomerName] = useState<string>();
  const [addressUpdate, setAddressUpdate] = useState<{ previous: PhilippineAddressValues; streetUpdated: boolean } | null>(null);
  const { address, delivery } = props;
  const latestAddress = useRef(address);
  const autoStreet = useRef("");
  useEffect(() => {
    latestAddress.current = address;
  }, [address]);

  function changeAddress(next: PhilippineAddressValues, postalCodeMode?: "lookup" | "preserve") {
    const previous = latestAddress.current;
    const regionFields = [
      "province", "city", "barangay", "provinceCode", "cityCode", "barangayCode",
    ] as const;
    const regionChanged = regionFields.some((field) => next[field] !== previous[field]);
    if (postalCodeMode === "lookup" || (regionChanged && postalCodeMode !== "preserve")) {
      const postalCode = findPhilippinePostalCode(next);
      if (postalCode) next = { ...next, postalCode };
    }

    latestAddress.current = next;
    const edits: Partial<PhilippineAddressValues> = {};
    for (const field of ["addressLine1", "postalCode"] as const) {
      if (next[field] !== previous[field]) edits[field] = next[field];
    }
    if (regionChanged) {
      for (const field of regionFields) edits[field] = next[field];
    }
    if (!Object.keys(edits).length) return false;
    props.onAddressEdits((current) => ({ ...current, ...edits }));
    return true;
  }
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
            helperText={
              props.phoneVerificationRequired
                ? "Verify your mobile number to place your order."
                : "Staff will manually verify this number before confirming your order."
            }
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
            {delivery.loading && (
              <p role="status" className="text-sm">
                Calculating delivery fee…
              </p>
            )}
            {delivery.error && (
              <p role="alert" className="text-sm text-destructive">
                {delivery.error}
              </p>
            )}
            {delivery.quote && !delivery.loading && !delivery.error && (
              <div
                role="status"
                className={`rounded-lg ${delivery.quote.feeMinor === 0 ? "bg-green-100 text-green-800" : "bg-secondary"} w-fit p-3 text-sm`}
              >
                {delivery.quote.gatewayName &&
                delivery.quote.distanceKm !== null ? (
                  <>
                    <p className="font-medium">
                      Nearest border gateway: {delivery.quote.gatewayName}
                    </p>
                    <p>
                      {delivery.quote.distanceKm.toFixed(2)} km{" "}
                      {delivery.quote.estimated
                        ? "(estimated, route unavailable)"
                        : "via non-expressway route"}
                    </p>
                    <p>
                      Base {formatPhp(delivery.quote.baseMinor)} + Distance{" "}
                      {formatPhp(delivery.quote.distanceMinor)}
                    </p>
                  </>
                ) : (
                  <p>Delivery · {delivery.quote.feeMinor === 0 && "Free"}</p>
                )}
              </div>
            )}
            {!delivery.loading && (delivery.error || delivery.quote) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={delivery.retry}
              >
                Refresh delivery quote
              </Button>
            )}
            {!delivery.quote && !delivery.loading && !delivery.error && (
              <p className="text-sm text-muted-foreground">
                Choose Cavite or place a delivery pin to calculate the fee.
              </p>
            )}
          </div>
        )}
      </section>

      {props.hasEbike && (
        <CheckoutIdentityDocuments
          files={props.identityFiles}
          showRequiredErrors={props.showIdentityErrors}
          onFilesChange={props.onIdentityFilesChange}
          selfie={props.identitySelfie}
          onSelfieChange={props.onIdentitySelfieChange}
          error={errorFor("documents")}
          onAddressRead={(scan) => {
            const previous = latestAddress.current;
            const next = mergeCheckoutIdAddress(previous, scan);
            if (!changeAddress(next, "preserve")) return false;
            const streetUpdated = next.addressLine1 !== previous.addressLine1;
            if (streetUpdated) autoStreet.current = "";
            setAddressUpdate({ previous, streetUpdated });
            delivery.reviewPin();
            return true;
          }}
        />
      )}

      <section
        aria-label="Address"
        className="space-y-4 rounded-xl border bg-card p-5 sm:p-6"
      >
        {addressUpdate && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent p-3 text-sm text-accent-foreground">
            <p role="status">
              {addressUpdate.streetUpdated ? "Street address updated to match your scanned ID." : "Address updated to match your scanned ID."}
              {props.fulfillment === "delivery" && " Review and confirm your delivery pin."}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => {
              changeAddress(addressUpdate.previous, "preserve");
              autoStreet.current = "";
              setAddressUpdate(null);
              delivery.reviewPin();
            }}>
              Restore previous address
            </Button>
          </div>
        )}
        <PhilippineAddressFields
          values={address}
          fieldErrors={props.fieldErrors}
          onChange={changeAddress}
          onCurrentLocation={(pin, _, confirmed) => delivery.selectPin(pin, latestAddress.current, confirmed)}
          disabled={false}
          required
        />
        {props.fulfillment === "delivery" && (
          <DeliveryDestination
            delivery={delivery}
            onAddressResolved={(pin, { streetAddress, ...location }) => {
              const currentStreet = latestAddress.current.addressLine1;
              const useAutoStreet =
                Boolean(streetAddress) &&
                (!currentStreet.trim() || currentStreet === autoStreet.current);
              if (useAutoStreet) autoStreet.current = streetAddress;
              changeAddress({
                ...latestAddress.current,
                ...location,
                ...(useAutoStreet ? { addressLine1: streetAddress } : {}),
              }, "lookup");
              delivery.selectPin(pin, latestAddress.current);
            }}
          />
        )}
        {[
          ["addressLine1", address.addressLine1],
          ["province", address.province],
          ["city", address.city],
          ["barangay", address.barangay],
          ["postalCode", address.postalCode],
          ["provinceCode", address.provinceCode ?? ""],
          ["cityCode", address.cityCode ?? ""],
          ["barangayCode", address.barangayCode ?? ""],
        ].map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
      </section>

      <CheckoutPaymentFields {...props} />
      <CheckoutPolicyFields
        fieldErrors={props.fieldErrors}
        legalPolicies={props.legalPolicies}
        accepted={props.policiesAccepted}
        onAcceptedChange={props.onPoliciesAcceptedChange}
      />
    </div>
  );
}
