"use client";

import { CreditCard } from "lucide-react";
import { Select } from "@/components/ui/Select";
import type { CheckoutOptions } from "@/data/commerce/checkout-options";
import type { Fulfillment } from "@/types/commerce-tables";

export interface CheckoutPaymentFieldsProps {
  fieldErrors?: Record<string, string[]>;
  fulfillment: Fulfillment;
  paymentMethod: "cash" | "online" | "home_credit" | "store_card";
  selectedMethod: string;
  paymentMethods: { value: string; label: string }[];
  paymentRecipients: CheckoutOptions["paymentRecipients"];
  paymentRecipientId: string;
  homeCreditAvailable: boolean;
  canPayReservation: boolean;
  paymentTiming: "reservation" | "full";
  onPaymentTimingChange: (value: "reservation" | "full") => void;
  cashUnavailable: boolean;
  onPaymentMethodChange: (value: string) => void;
  onPaymentRecipientChange: (value: string) => void;
}

export function CheckoutPaymentFields(props: CheckoutPaymentFieldsProps) {
  const errorFor = (name: string) => props.fieldErrors?.[name]?.join(" ");
  const selectedPaymentAccount = props.paymentRecipients.find(
    (recipient) => recipient.id === props.paymentRecipientId,
  );

  return (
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
        {props.paymentMethods.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
        {props.homeCreditAvailable && (
          <option value="home_credit">Home Credit (store pickup)</option>
        )}
      </Select>
      {props.cashUnavailable && (
        <p className="text-sm text-muted-foreground">
          Cash is unavailable for pickup orders with an e-bike reservation
          fee. Choose another available payment method.
        </p>
      )}
      {props.paymentMethod === "home_credit" && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          Apply for Home Credit and pay any downpayment in person at your
          pickup branch.
        </p>
      )}
      {props.paymentMethod === "store_card" && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          Pay by card at the pickup branch’s POS terminal.
        </p>
      )}
      {props.fulfillment === "delivery" &&
        props.paymentMethod === "online" && (
          <p className="text-sm text-muted-foreground">
            Online payment for delivery orders must be paid in full.
          </p>
        )}
      {props.canPayReservation && (
        <Select
          label="Amount to pay online"
          error={errorFor("paymentTiming")}
          value={props.paymentTiming}
          onValueChange={(value) =>
            props.onPaymentTimingChange(
              value === "full" ? "full" : "reservation",
            )
          }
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
              error={
                errorFor("paymentRecipientId") ?? errorFor("paymentProvider")
              }
              leadingIcon={<CreditCard className="h-4 w-4" />}
              value={props.paymentRecipientId}
              onValueChange={props.onPaymentRecipientChange}
            >
              {props.paymentRecipients.map((recipient) => (
                <option key={recipient.id} value={recipient.id}>
                  {recipient.recipientName}
                </option>
              ))}
            </Select>
          )}
          <div className="space-y-1 text-sm text-muted-foreground">
            <p className="break-words">
              <strong>Account name</strong>{" "}
              {selectedPaymentAccount.recipientName}
            </p>
            <p className="break-words">
              <strong>Account number</strong>{" "}
              {selectedPaymentAccount.accountNumber}
            </p>
            {selectedPaymentAccount.instructions && (
              <p className="whitespace-pre-line break-words">
                {selectedPaymentAccount.instructions}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
