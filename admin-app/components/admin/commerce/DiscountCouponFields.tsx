import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

function generateCouponCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = crypto.getRandomValues(new Uint8Array(4));
  return (
    "NJET-" +
    Array.from(random, (byte) => alphabet[byte % alphabet.length]).join("")
  );
}

export function DiscountCouponFields({ couponCode, setCouponCode, limit }: {
  couponCode: string;
  setCouponCode: (code: string) => void;
  limit?: number | null;
}) {
  return (
    <>
      <div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <Input
            label="Coupon code"
            name="couponCode"
            value={couponCode}
            onChange={(event) =>
              setCouponCode(event.target.value.toUpperCase().replace(/\s/g, ""))
            }
            className="font-mono uppercase"
            maxLength={32}
            autoCapitalize="characters"
            spellCheck={false}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setCouponCode(generateCouponCode())}
          >
            Generate
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Leave blank for an automatic discount.
        </p>
      </div>
      {couponCode.length > 0 && (
        <Input
          label="Maximum coupon redemptions"
          name="maxRedemptions"
          type="number"
          min="1"
          step="1"
          defaultValue={limit ?? ""}
          helperText="Optional redemption limit for this coupon."
        />
      )}
    </>
  );
}
