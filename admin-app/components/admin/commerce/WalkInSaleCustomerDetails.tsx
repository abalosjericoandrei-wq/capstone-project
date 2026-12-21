"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  PhilippineAddressFields,
  type PhilippineAddressValues,
} from "@/components/admin/commerce/PhilippineAddressFields";
import type { WalkInBranchOption } from "@/data/commerce/walk-in-sales";

export function WalkInSaleCustomerDetails({
  branches,
  fieldErrors,
  branchId,
  canChooseBranch,
  customerName,
  contactNumber,
  address,
  disabled,
  onBranchChange,
  onCustomerNameChange,
  onContactNumberChange,
  onAddressChange,
}: {
  fieldErrors?: Record<string, string[]>;
  branches: WalkInBranchOption[];
  branchId: string;
  canChooseBranch: boolean;
  customerName: string;
  contactNumber: string;
  address: PhilippineAddressValues;
  disabled: boolean;
  onBranchChange: (branchId: string) => void;
  onCustomerNameChange: (value: string) => void;
  onContactNumberChange: (value: string) => void;
  onAddressChange: (address: PhilippineAddressValues) => void;
}) {
  const hasAddress = Object.values(address).some(Boolean);
  const addressError = Object.keys(address).some((field) => fieldErrors?.[field]?.length);
  const [expanded, setExpanded] = useState<boolean>();
  const showAddress = addressError || (expanded ?? hasAddress);

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Customer and sale information</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Input
          label="Customer name"
          autoComplete="name"
          minLength={2}
          maxLength={100}
          required
          value={customerName}
          onChange={(event) => onCustomerNameChange(event.target.value)}
        />
        <Input
          label="Contact number"
          type="tel"
          autoComplete="tel"
          pattern="[0-9]{7,11}"
          minLength={7}
          maxLength={11}
          required
          value={contactNumber}
          onChange={(event) =>
            onContactNumberChange(
              event.target.value.replace(/[^0-9]/g, "").slice(0, 11),
            )
          }
        />
        {canChooseBranch ? (
          <Select
            label="Selling branch"
            value={branchId}
            disabled={disabled}
            required
            onValueChange={(value) => onBranchChange(value)}
          >
            <option value="" disabled>
              Select a branch
            </option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
        ) : (
          <p className="self-end pb-2 text-sm text-muted-foreground">
            Branch:{" "}
            <span className="font-medium text-foreground">
              {branches.find(({ id }) => id === branchId)?.name}
            </span>
          </p>
        )}
      </div>
      <button
        type="button"
        aria-expanded={showAddress}
        disabled={addressError}
        className="text-sm font-medium text-primary hover:underline"
        onClick={() => setExpanded(!showAddress)}
      >
        {showAddress ? "Hide customer address" : hasAddress ? "Show customer address" : "+ Add customer address (optional)"}
      </button>
      {showAddress && (
        <PhilippineAddressFields
          values={address}
          fieldErrors={fieldErrors}
          onChange={onAddressChange}
          disabled={disabled}
          enableLocationAutofill={false}
        />
      )}
    </section>
  );
}
