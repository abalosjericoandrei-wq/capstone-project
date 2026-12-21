"use client";

import { prepareAdminFormSave } from "@/components/admin/admin-edit-form-state";
import { DiscountCouponFields } from "./DiscountCouponFields";
import { Modal } from "@/components/ui/Modal";
import { DiscountValidityFields, toLocalDateTime } from "./DiscountValidityFields";
import { useEffect, useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { saveProductDiscount } from "@/data/commerce/discounts-client";
import { DiscountTargetSelector } from "@/components/admin/commerce/DiscountTargetSelector";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { formatPhp, parsePhpAmount } from "@/lib/commerce";
import type { ProductDiscountAdminRow } from "@/lib/validations/product-discount";
import type { Database } from "@/types/database";

type Product = Database["public"]["Tables"]["products"]["Row"];
type Variant = Database["public"]["Tables"]["product_variants"]["Row"];
type Category = Database["public"]["Tables"]["product_categories"]["Row"];
type DiscountType = "percentage" | "fixed";

function initialDateTime(value: string | null | undefined) {
  return value ? toLocalDateTime(new Date(value)) : "";
}

function toIsoDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

export function ProductDiscountEditor({
  discount,
  products,
  variants,
  categories,
  onCancel,
  onSaved,
}: {
  discount?: ProductDiscountAdminRow;
  products: Product[];
  variants: Variant[];
  categories: Category[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = previous; };
  }, []);
  const [type, setType] = useState<DiscountType>(
    discount?.discount_type ?? "percentage",
  );
  const [amount, setAmount] = useState(
    discount ? String(discount.value / 100) : "",
  );
  const [variantIds, setVariantIds] = useState(
    discount?.targets.flatMap((target) => target.product_variant_id ?? []) ??
      [],
  );
  const [categoryIds, setCategoryIds] = useState(
    discount?.targets.flatMap((target) => target.product_category_id ?? []) ??
      [],
  );
  const [couponCode, setCouponCode] = useState(discount?.coupon_code ?? "");
  const [startsAt, setStartsAt] = useState(() =>
    initialDateTime(discount?.starts_at),
  );
  const [endsAt, setEndsAt] = useState(() =>
    initialDateTime(discount?.ends_at),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const percentage = type === "percentage";
  const value = parsePhpAmount(amount);
  const validValue =
    value !== null && (percentage ? value >= 100 && value <= 10000 : value > 0);
  const targetsVariants = variantIds.length > 0;
  const startTime = toIsoDateTime(startsAt);
  const endTime = toIsoDateTime(endsAt);
  const invalidRange = Boolean(startTime && endTime && endTime < startTime);

  const productsById = new Map(products.map(({ id, name }) => [id, name]));
  const variantOptions = variants
    .filter((variant) => variant.active || variantIds.includes(variant.id))
    .map((variant) => ({
      id: variant.id,
      label: `${productsById.get(variant.product_id) ?? "Product"} · ${variant.name} · ${variant.sku}`,
    }));
  const categoryOptions = categories.map(({ id, name }) => ({
    id,
    label: name,
  }));
  const chosenIds = targetsVariants ? variantIds : categoryIds;
  const chosenOptions = targetsVariants ? variantOptions : categoryOptions;
  const targetLabel =
    chosenIds.length === 1
      ? chosenOptions.find(({ id }) => id === chosenIds[0])?.label
      : undefined;
  const targetSummary = chosenIds.length
    ? `Applies to ${targetLabel ?? (targetsVariants ? `${chosenIds.length} variant(s)` : `${chosenIds.length} categories`)}`
    : "Choose a target";
  const valueSummary = validValue
    ? percentage
      ? `${value / 100}% off`
      : `${formatPhp(value)} off`
    : "Enter a discount amount";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    if (busy) return;
    setError(null);
    if (invalidRange || (startsAt && !startTime) || (endsAt && !endTime)) {
      setError("Ends at must be on or after Starts at. Enter valid dates.");
      return;
    }
    if (!validValue) {
      setError(
        percentage
          ? "Enter a percentage from 1 to 100."
          : "Enter a valid discount amount.",
      );
      return;
    }
    setBusy(true);
    const formData = new FormData(event.currentTarget);
    const limitInput = String(formData.get("maxRedemptions") ?? "").trim();
    const maxRedemptions = limitInput ? Number(limitInput) : null;
    try {
      const result = await saveProductDiscount({
        id: discount?.id ?? null,
        name: formData.get("name"),
        discountType: type,
        value,
        couponCode,
        startsAt: startTime,
        endsAt: endTime,
        maxRedemptions,
        active: formData.get("active") === "on",
        targets: chosenIds.map((id) => ({
          productVariantId: targetsVariants ? id : null,
          productCategoryId: targetsVariants ? null : id,
        })),
      });
      if (!result.success) {
        const message =
          Object.values(result.fieldErrors ?? {}).flat()[0] ?? result.error;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(discount ? "Discount updated." : "Discount created.");
      markSaved();
      onSaved();
    } catch (saveError) {
      console.error("Could not save product discount.", saveError);
      setError("Could not save this discount. Please try again.");
      toast.error("Could not save this discount. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open placement="right" title={discount ? "Edit discount" : "Create discount"}
      onClose={() => { if (!busy) onCancel(); }}
      footer={
        <div className="space-y-2 pb-3">
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" data-admin-cancel onClick={onCancel} disabled={busy}>Cancel</Button>
            <Button type="submit" form={formId} loading={busy}>Save discount</Button>
          </div>
        </div>
      }>
      <form id={formId} data-admin-edit className="space-y-3" onSubmit={submit}>
        <h3 className="font-semibold">Discount information</h3>
        <Input
          label="Discount name"
          name="name"
          defaultValue={discount?.name ?? ""}
          maxLength={120}
          required
        />
        <h3 className="border-t pt-3 font-semibold">Discount value and type</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Discount type"
            value={type}
            onValueChange={(value) =>
              setType(value === "fixed" ? "fixed" : "percentage")
            }
          >
            <option value="percentage">Percentage</option>
            <option value="fixed">Fixed PHP amount</option>
          </Select>
          <Input
            label={percentage ? "Percentage off" : "Discount amount (PHP)"}
            name="value"
            type="number"
            className="number-no-spinner"
            min={percentage ? "1" : "0.01"}
            max={percentage ? "100" : "21474836.47"}
            step="0.01"
            trailingIcon={percentage ? "%" : undefined}
            leadingIcon={percentage ? undefined : "₱"}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </div>
        <h3 className="border-t pt-3 font-semibold">Applicable products or categories</h3>
        <span hidden data-admin-edit-value={JSON.stringify([variantIds, categoryIds])} />
        <div className="grid gap-4 md:grid-cols-2">
          <DiscountTargetSelector
            label="Target variants"
            helperText="Choose one or more specific variants."
            options={variantOptions}
            selectedIds={variantIds}
            onToggle={(id) => setVariantIds((current) => toggleId(current, id))}
            onClear={() => setVariantIds([])}
          />
          <DiscountTargetSelector
            label="Target categories"
            helperText={
              targetsVariants
                ? "Specific variants selected. Clear variants to target whole categories instead." +
                  (categoryIds.length
                    ? " Saving will exclude the selected categories."
                    : "")
                : "Select the categories this discount can apply to."
            }
            options={categoryOptions}
            selectedIds={categoryIds}
            disabled={targetsVariants}
            onToggle={(id) => setCategoryIds((current) => toggleId(current, id))}
          />
        </div>
        <h3 className="border-t pt-3 font-semibold">Validity period</h3>
        <DiscountValidityFields startsAt={startsAt} endsAt={endsAt} startTime={startTime}
          invalidRange={invalidRange} setStartsAt={setStartsAt} setEndsAt={setEndsAt} />
        <h3 className="border-t pt-3 font-semibold">Coupon and redemption restrictions</h3>
        <DiscountCouponFields couponCode={couponCode} setCouponCode={setCouponCode} limit={discount?.max_redemptions} />
        <h3 className="border-t pt-3 font-semibold">Availability</h3>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name="active"
            defaultChecked={discount?.active ?? true}
            className="size-4 accent-primary"
          />
          Enable discount during its scheduled dates
        </label>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {valueSummary} · {targetSummary} ·{" "}
          {couponCode ? `Coupon required (${couponCode})` : "Automatic discount"}
        </p>
      </form>
    </Modal>
  );
}
