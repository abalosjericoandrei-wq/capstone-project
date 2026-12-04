'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useId, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { dispatchBranchTransferAction } from '@/data/actions/commerce-admin';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useInvalidateAdminProductsQuery } from '@/data/commerce/admin-products-client';
import type { ProductType } from '@/types/commerce-tables';

type Variant = { id: string; sku: string; name: string; productType: ProductType };
type Unit = {
  id: string;
  variant_id: string;
  branch_id: string;
  serial_number: string | null;
  motor_number: string | null;
  status: string;
  transfer_id: string | null;
};
type Line = { variantId: string; quantity: number; unitIds: string[] };

export function BranchTransferForm({
  branches,
  variants,
  inventory,
  units,
  sourceBranchId: initialSourceBranchId,
  variantId: initialVariantId,
  assignedBranchId,
  footerTarget,
  onCancel,
  onSaved,
}: {
  branches: { id: string; name: string; active: boolean }[];
  variants: Variant[];
  inventory: { branch_id: string; variant_id: string; stock: number }[];
  units: Unit[];
  sourceBranchId: string;
  variantId: string;
  assignedBranchId: string | null;
  footerTarget: HTMLDivElement | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const invalidateProducts = useInvalidateAdminProductsQuery();
  const activeBranches = branches.filter((branch) => branch.active);
  const sourceBranchId = assignedBranchId
    ?? (activeBranches.some((branch) => branch.id === initialSourceBranchId)
      ? initialSourceBranchId
      : activeBranches[0]?.id ?? '');
  const [selectedSourceBranchId, setSourceBranchId] = useState(sourceBranchId);
  const [destinationBranchId, setDestinationBranchId] = useState(
    activeBranches.find((branch) => branch.id !== sourceBranchId)?.id ?? ''
  );
  const [lines, setLines] = useState<Line[]>([{
    variantId: variants.some((variant) => variant.id === initialVariantId) ? initialVariantId : '',
    quantity: 1,
    unitIds: [],
  }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lines.some((line) => variants.some((variant) =>
      variant.id === line.variantId && variant.productType === 'ebike',
    ) && line.unitIds.length === 0)) {
      setError('Select at least one serial number for each e-bike variant.');
      return;
    }
    const markSaved = prepareAdminFormSave(event.currentTarget);
    setBusy(true);
    setError(null);
    const formData = new FormData(event.currentTarget);
    try {
      const result = await dispatchBranchTransferAction({
        sourceBranchId: selectedSourceBranchId,
        destinationBranchId,
        note: String(formData.get('note') ?? '').trim() || null,
        items: lines.map((line) => ({
          variantId: line.variantId,
          quantity: line.unitIds.length || line.quantity,
          unitIds: line.unitIds,
        })),
      });
      if (!result.success) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success('Branch transfer dispatched.');
      void invalidateProducts();
      markSaved();
      onSaved();
    } catch (dispatchError) {
      console.error('Could not dispatch branch transfer.', dispatchError);
      const message = 'Could not dispatch this transfer. Please try again.';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const updateLine = (index: number, patch: Partial<Line>) => {
    setLines((current) => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, ...patch } : line
    ));
  };

  return (
    <form id={formId} data-admin-edit className="space-y-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        {assignedBranchId ? (
          <p className="self-end rounded-md border px-3 py-3 text-sm">
            From branch: {branches.find((branch) => branch.id === assignedBranchId)?.name ?? 'Assigned branch'}
            {!branches.find((branch) => branch.id === assignedBranchId)?.active && ' (inactive)'}
          </p>
        ) : (
          <Select label="From branch" value={selectedSourceBranchId} onValueChange={(value) => {
            setSourceBranchId(value);
            if (destinationBranchId === value) {
              setDestinationBranchId(activeBranches.find((branch) => branch.id !== value)?.id ?? '');
            }
            setLines((current) => current.map((line) => ({ ...line, unitIds: [] })));
          }} required>
            {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </Select>
        )}
        <Select label="To branch" value={destinationBranchId} onValueChange={(value) => setDestinationBranchId(value)} required>
          {activeBranches.filter((branch) => branch.id !== selectedSourceBranchId).map((branch) => (
            <option key={branch.id} value={branch.id}>{branch.name}</option>
          ))}
        </Select>
      </div>
      {lines.map((line, index) => {
        const variant = variants.find((entry) => entry.id === line.variantId);
        const available = units.filter((unit) =>
          unit.variant_id === line.variantId
          && unit.branch_id === selectedSourceBranchId
          && unit.status === 'in_stock'
        );
        const selectedCount = available.filter((unit) => line.unitIds.includes(unit.id)).length;
        const allSelected = available.length > 0 && selectedCount === available.length;
        const batchStock = inventory.find((entry) =>
          entry.branch_id === selectedSourceBranchId && entry.variant_id === line.variantId
        )?.stock ?? 0;
        return (
          <div key={index} className="space-y-3 rounded-lg border p-3">
            <div className="flex items-start gap-3">
              <Select label={`Variant ${index + 1}`} value={line.variantId} onValueChange={(value) => updateLine(index, {
                variantId: value, quantity: 1, unitIds: [],
              })} required containerClassName="flex-1">
                <option value="">Select a variant</option>
                {variants.map((entry) => <option key={entry.id} value={entry.id}>{entry.sku} - {entry.name}</option>)}
              </Select>
              {lines.length > 1 && (
                <Button type="button" variant="ghost" size="icon" aria-label="Remove transfer line" className="mt-7" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            {variant?.productType === 'ebike' ? (
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium">E-bikes to dispatch (select serial numbers)</legend>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground" aria-live="polite">
                    {selectedCount} of {available.length} selected
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!available.length}
                    onClick={() => updateLine(index, { unitIds: allSelected ? [] : available.map((unit) => unit.id) })}
                  >
                    {allSelected ? 'Clear' : 'Select all'}
                  </Button>
                </div>
                {available.length ? (
                  <div className="grid max-h-48 gap-2 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
                    {available.map((unit) => {
                      const checked = line.unitIds.includes(unit.id);
                      return (
                        <label key={unit.id} className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-md border p-2 ${checked ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'}`}>
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-primary"
                            checked={checked}
                            onChange={(event) => updateLine(index, {
                              unitIds: event.target.checked
                                ? [...line.unitIds, unit.id]
                                : line.unitIds.filter((id) => id !== unit.id),
                            })}
                          />
                          <span className="min-w-0 break-words text-sm">
                            <span className="block font-medium">{unit.serial_number}</span>
                            <span className="block text-xs text-muted-foreground">Motor {unit.motor_number ?? 'not recorded'}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No e-bikes are available at the source branch.</p>
                )}
              </fieldset>
            ) : variant ? (
              <Input
                label={`Quantity to dispatch (${batchStock} on hand)`}
                type="number"
                min="1"
                max={batchStock}
                value={line.quantity}
                onChange={(event) => updateLine(index, { quantity: Number(event.target.value) })}
                required
              />
            ) : null}
          </div>
        );
      })}
      <Button type="button" variant="outline" onClick={() => setLines((current) => [
        ...current, { variantId: '', quantity: 1, unitIds: [] },
      ])}>
        <Plus className="mr-2 h-4 w-4" aria-hidden="true" /> Add another variant
      </Button>
      <Input name="note" label="Transfer note (optional)" maxLength={500} />
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {footerTarget && createPortal(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" data-admin-cancel onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            className="h-11 w-full sm:w-auto"
            loading={busy}
            disabled={
              activeBranches.length < 2
              || !activeBranches.some((branch) => branch.id === selectedSourceBranchId)
              || !activeBranches.some((branch) => branch.id === destinationBranchId)
            }
          >
            Dispatch transfer
          </Button>
        </div>,
        footerTarget,
      )}
    </form>
  );
}
