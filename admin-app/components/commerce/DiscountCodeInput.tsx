"use client";

import { useState } from "react";
import { readStorefrontCoupon } from "@/data/commerce/discounts-client";
import { previewProductDiscountAction } from "@/data/actions/product-discounts";
import type { DiscountQuoteRow } from "@/lib/validations/product-discount";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type DiscountChannel = "storefront" | "walk_in";

export function DiscountCodeInput({
  channel,
  items,
  phone,
  appliedCode,
  fieldError,
  disabled,
  onApplied,
  onCleared,
}: {
  channel: DiscountChannel;
  items: { variantId: string; quantity: number }[];
  phone?: string;
  appliedCode?: string;
  fieldError?: string;
  disabled: boolean;
  onApplied: (code: string, rows: DiscountQuoteRow[], expiresAt?: number | null) => void;
  onCleared: () => void;
}) {
  const [code, setCode] = useState(appliedCode ?? "");
  const applied = Boolean(appliedCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const couponCode = code.trim().toUpperCase();
      if (channel === "storefront") {
        const quote = await readStorefrontCoupon(couponCode, items);
        setCode(couponCode);
        onApplied(couponCode, quote.rows, quote.expiresAt);
        return;
      }
      const result = await previewProductDiscountAction({ channel, couponCode, phone: phone ?? "", items });
      if (!result.success) {
        setError(result.error);
        return;
      }
      if (!result.data.some((row) => row.discount_code === couponCode)) {
        setError("This coupon does not apply to the items in your order.");
        return;
      }
      setCode(couponCode);
      onApplied(couponCode, result.data);
    } catch (previewError) {
      console.error("Could not apply product discount code.", previewError);
      setError(previewError instanceof Error ? previewError.message : "The coupon could not be checked. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setCode("");
    setError(null);
    onCleared();
  };

  const [expanded, setExpanded] = useState(false);
  const walkIn = channel === "walk_in";
  const open = !walkIn || expanded || applied || Boolean(error || fieldError);
  return (
    <section className={walkIn ? "space-y-2" : "space-y-3 rounded-xl border bg-card p-4"}>
      {walkIn && !applied && !error && !fieldError && (
        <button type="button" className="font-medium text-primary hover:underline"
          aria-expanded={open} onClick={() => setExpanded(!expanded)}>
          {open ? "Hide coupon" : "Apply coupon"}
        </button>
      )}
      {open && (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 w-full flex-1">
              <Input
                label="Coupon code"
                onKeyDown={(event) => {
                  if (walkIn && event.key === "Enter") {
                    event.preventDefault();
                    if (!disabled && code.trim() && items.length && phone?.trim() && !applied) void apply();
                  }
                }}
                error={fieldError}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  onCleared();
                  setError(null);
                }}
                maxLength={32}
                autoCapitalize="characters"
                disabled={disabled || busy}
                placeholder="Enter code"
                className="w-full"
              />
            </div>
            {applied ? (
              <Button
                type="button"
                variant="outline"
                onClick={clear}
                disabled={disabled || busy}
                className="shrink-0"
              >
                Remove code
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => void apply()}
                disabled={
                  disabled ||
                  busy ||
                  !code.trim() ||
                  !items.length ||
                  (channel === "walk_in" && !phone?.trim())
                }
                loading={busy}
                className="shrink-0"
              >
                Apply
              </Button>
            )}
          </div>
          {channel === "walk_in" && !phone?.trim() && (
            <p className="text-xs text-muted-foreground">
              Enter the customer phone number to check a coupon.
            </p>
          )}
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          {applied && (
            <p className="text-sm text-foreground" role="status">
              Coupon applied to eligible items.
            </p>
          )}
        </>
      )}
    </section>
  );
}
