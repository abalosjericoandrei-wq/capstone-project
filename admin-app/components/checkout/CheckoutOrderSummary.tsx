"use client";

import Link from "next/link";
import type { CheckoutSubmissionError } from "@/components/checkout/useCheckoutSubmission";
import { Button } from "@/components/ui/Button";
import { formatPhp } from "@/lib/commerce";
import type { CartVariant } from "@/data/commerce/catalog-client";
import { ProductImage } from "@/components/shop/ProductImage";
import { ProductPrice } from "@/components/shop/ProductPrice";
import type { MouseEventHandler, ReactNode } from "react";

type CheckoutLine = {
  variantId: string;
  quantity: number;
  variant: CartVariant | null;
};

export function CheckoutOrderSummary({
  onPlaceOrder,
  couponInput,
  itemsError,
  retryable,
  submissionError,
  items,
  subtotal,
  discountTotal,
  deliveryFee,
  deliveryQuoteReady,
  deliveryOrderReady,
  deliveryPinConfirmed,
  total,
  reservationDue,
  fulfillment,
  paymentMethod,
  onlineDue,
  stockAvailable,
  paymentAvailable,
  allVariantsLoaded,
  loading,
  busy,
  phoneVerificationReady,
}: {
  onPlaceOrder: MouseEventHandler<HTMLButtonElement>;
  couponInput: ReactNode;
  itemsError?: string;
  retryable: boolean;
  submissionError: CheckoutSubmissionError | null;
  items: CheckoutLine[];
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  deliveryQuoteReady: boolean;
  deliveryOrderReady: boolean;
  deliveryPinConfirmed: boolean;
  total: number;
  reservationDue: number;
  fulfillment: "pickup" | "delivery";
  paymentMethod: "cash" | "online" | "home_credit" | "store_card";
  onlineDue: number;
  stockAvailable: boolean;
  paymentAvailable: boolean;
  allVariantsLoaded: boolean;
  loading: boolean;
  busy: boolean;
  phoneVerificationReady: boolean;
}) {
  return (
    <aside className="h-fit min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5 lg:sticky lg:top-28 lg:self-start">
      <h2 className="text-lg font-semibold">Order summary</h2>
      {couponInput}
      {itemsError && (
        <p
          className="text-sm text-destructive"
          role="alert"
          tabIndex={-1}
          data-checkout-items-error
        >
          {itemsError}
        </p>
      )}
      <ul className="space-y-4 border-b pb-4">
        {items.map((item) => (
          <li key={item.variantId} className="min-w-0 space-y-2 text-sm">
            <div className="flex min-w-0 items-start gap-3">
              <ProductImage
                path={
                  item.variant?.imagePath ??
                  item.variant?.productImagePath ??
                  null
                }
                alt={
                  item.variant
                    ? `${item.variant.productName} - ${item.variant.name}`
                    : "Unavailable item"
                }
                className="size-12 shrink-0 rounded-md aspect-square"
              />
              <div className="min-h-14 min-w-0 flex-1">
                <p className="min-h-5 break-words font-medium leading-5">
                  {item.variant?.productName ?? "Unavailable item"}
                </p>
                <p className="mt-0.5 min-h-4 break-words text-xs text-muted-foreground">
                  {item.variant?.name}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Qty {item.quantity}
                </p>
              </div>
            </div>
            <ProductPrice
              priceMinor={(item.variant?.price_minor ?? 0) * item.quantity}
              listPriceMinor={
                (item.variant?.list_price_minor ?? 0) * item.quantity
              }
              className="w-full justify-end text-right"
            />
          </li>
        ))}
      </ul>
      <div className="space-y-2 text-sm">
        {discountTotal > 0 && (
          <>
            <p className="flex items-start justify-between gap-3">
              <span className="min-w-0">Items before discount</span>
              <span className="shrink-0 text-right tabular-nums">
                {formatPhp(subtotal + discountTotal)}
              </span>
            </p>
            <p className="flex items-start justify-between gap-3 text-foreground">
              <span className="min-w-0">Discount</span>
              <span className="shrink-0 text-right tabular-nums">
                -{formatPhp(discountTotal)}
              </span>
            </p>
          </>
        )}
        <p className="flex items-start justify-between gap-3">
          <span className="min-w-0">Subtotal</span>
          <span className="shrink-0 text-right tabular-nums">
            {formatPhp(subtotal)}
          </span>
        </p>
        {fulfillment === "delivery" && (
          <p className="flex items-start justify-between gap-3">
            <span className="min-w-0">Delivery</span>
            <span className="shrink-0 text-right tabular-nums">
              {deliveryQuoteReady
                ? deliveryFee
                  ? formatPhp(deliveryFee)
                  : "Free"
                : "Pending quote"}
            </span>
          </p>
        )}
        <p className="flex items-start justify-between gap-3 border-t pt-3 font-semibold">
          <span className="min-w-0">Total</span>
          <span className="shrink-0 text-right tabular-nums">
            {deliveryQuoteReady ? formatPhp(total) : "Pending quote"}
          </span>
        </p>
      </div>
      {paymentMethod !== "cash" && deliveryQuoteReady && (
        <div className="space-y-1 rounded-lg bg-secondary p-3 text-xs leading-5">
          <p>
            Online payment due: <strong>{formatPhp(onlineDue)}</strong>
          </p>
          {paymentMethod === "online" ? (
            <>
              <p>
                Remaining balance: {formatPhp(total - onlineDue)}
                {reservationDue > 0 ? " · Due at pickup." : ""}
              </p>
              <p>
                Submit payment proof within one hour after placing your order.
              </p>
            </>
          ) : (
            <p>
              {paymentMethod === "home_credit"
                ? "Apply and pay any downpayment at the pickup branch."
                : "Pay the total at the pickup branch."}
            </p>
          )}
        </div>
      )}
      {!stockAvailable && allVariantsLoaded && (
        <p className="text-xs text-destructive" role="alert">
          Not enough stock is available for this fulfillment option.
        </p>
      )}
      {!paymentAvailable && (
        <p className="text-xs text-destructive" role="alert">
          The selected payment method is unavailable.
        </p>
      )}
      {!phoneVerificationReady && (
        <p className="text-xs text-muted-foreground" role="status">
          Verify your contact number before placing the order.
        </p>
      )}
      {submissionError && (
        <div
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
          tabIndex={-1}
          data-checkout-submission-error
        >
          <p>{submissionError.message}</p>
          {submissionError.nextStep && (
            <Link
              href={
                submissionError.nextStep === "order-history"
                  ? "/orders"
                  : "/login?redirect=%2Fcheckout"
              }
              className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
            >
              {submissionError.nextStep === "order-history"
                ? "View order history"
                : "Sign in to continue"}
            </Link>
          )}
        </div>
      )}
      {deliveryQuoteReady && !deliveryOrderReady && (
        <p className="text-xs text-muted-foreground">
          Complete the delivery address to place your order.
        </p>
      )}
      {deliveryQuoteReady && !deliveryPinConfirmed && (
        <p className="text-xs text-muted-foreground">
          Confirm the delivery pin in the Address card to place your order.
        </p>
      )}
      <Button
        data-chat-clearance
        type="submit"
        onClick={onPlaceOrder}
        className="min-h-11 w-full"
        loading={busy}
        disabled={
          !retryable &&
          (loading ||
            !allVariantsLoaded ||
            !stockAvailable ||
            !paymentAvailable ||
            !phoneVerificationReady ||
            !deliveryQuoteReady ||
            !deliveryOrderReady ||
            !deliveryPinConfirmed)
        }
      >
        {retryable ? "Retry order" : "Place order"}
      </Button>
      <p className="text-xs leading-5 text-muted-foreground">
        Stock is not held until staff confirms your order.
        {fulfillment === "delivery"
          ? paymentMethod === "cash" &&
            " Full amount is paid in cash upon delivery."
          : onlineDue < total &&
            " Remaining balance is paid at the store visit."}
      </p>
    </aside>
  );
}
