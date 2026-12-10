"use client";

import { prepareAdminFormSave } from "@/components/admin/admin-edit-form-state";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Boxes } from "lucide-react";
import { saveCommerceInventoryAction } from "@/data/actions/commerce-admin";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useInvalidateAdminProductsQuery } from "@/data/commerce/admin-products-client";
import { useInvalidateInventoryValuationQuery } from "@/data/commerce/inventory-valuation-client";

export function BatchStockForm({
  branchId,
  variantId,
  stock,
  suggestedUnitCostMinor,
  onCancel,
  onSaved,
}: {
  branchId: string;
  variantId: string;
  stock: number;
  suggestedUnitCostMinor: number | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const invalidateProducts = useInvalidateAdminProductsQuery();
  const invalidateValuation = useInvalidateInventoryValuationQuery();
  const [quantity, setQuantity] = useState(String(stock));
  const [unitCost, setUnitCost] = useState(() =>
    suggestedUnitCostMinor && suggestedUnitCostMinor > 0 ? (suggestedUnitCostMinor / 100).toFixed(2) : "",
  );
  const addingStock = Number(quantity) > stock;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    if (busy) return;
    const unitCostMinor = addingStock ? Math.round(Number(unitCost) * 100) : undefined;
    if (addingStock && (!/^(?:\d+|\d*\.\d{1,2})$/.test(unitCost) || !unitCostMinor || unitCostMinor > 2147483647)) {
      setError("Enter a unit cost between PHP 0.01 and PHP 21,474,836.47.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await saveCommerceInventoryAction({
        branchId,
        variantId,
        stock: Number(quantity),
        unitCostMinor,
      });
      if (!result.success) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Stock quantity saved.");
      void invalidateProducts();
      void invalidateValuation();
      markSaved();
      onSaved();
    } catch (saveError) {
      console.error("Could not update batch stock.", saveError);
      const message = "Could not update stock. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form data-admin-edit className="space-y-4" onSubmit={submit}>
      <Input
        name="stock"
        label="Adjusted on-hand quantity"
        type="number"
        min="0"
        max="1000000"
        step="1"
        value={quantity}
        onChange={(event) => setQuantity(event.target.value)}
        required
        leadingIcon={<Boxes className="h-4 w-4" />}
      />
      {addingStock && (
        <Input
          name="unitCost"
          label="Unit cost (PHP)"
          type="number"
          min="0.01"
          max="21474836.47"
          step="0.01"
          value={unitCost}
          onChange={(event) => setUnitCost(event.target.value)}
          helperText={suggestedUnitCostMinor && suggestedUnitCostMinor > 0
            ? "Suggested from the last recorded receipt for this variant. You can override it."
            : "Enter the cost per added unit. Minimum PHP 0.01."}
          required
        />
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          data-admin-cancel onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Save adjustment
        </Button>
      </div>
    </form>
  );
}
