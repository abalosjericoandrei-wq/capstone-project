'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { OrderPhysicalUnitSelector } from '@/components/admin/commerce/OrderPhysicalUnitSelector';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { getOrderPhysicalUnitsAction, reassignOrderPhysicalUnitsAction } from '@/data/actions/order-physical-units';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';
import { useInvalidateAdminProductsQuery } from '@/data/commerce/admin-products-client';
import type { StaffOrder } from '@/data/commerce/admin-orders';
import type { OrderPhysicalUnit, OrderUnitReassignment } from '@/data/commerce/order-physical-units';

export function ChangeOrderUnitsDialog({ orderId, items, assigned, onClose }: {
  orderId: string;
  items: StaffOrder['items'];
  assigned: OrderPhysicalUnit[];
  onClose: () => void;
}) {
  const profile = useAdminProfile();
  const client = useQueryClient();
  const invalidateProducts = useInvalidateAdminProductsQuery();
  const [original] = useState(assigned);
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: [...adminOrdersQueryKey, profile.id, 'unit-edit-options', profile.branch_id, profile.is_full_access, orderId],
    queryFn: async () => {
      const result = await getOrderPhysicalUnitsAction({ orderId, includeAvailable: true });
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    refetchOnMount: 'always',
  });

  const unitsByItem = new Map(items.map((item) => [
    item.id, query.data?.filter((unit) => unit.order_item_id === item.id) ?? [],
  ]));
  const assignments: OrderUnitReassignment[] = original.map((unit) => ({
    item_id: unit.order_item_id,
    previous_unit_id: unit.id,
    unit_id: selection[unit.id] ?? unit.id,
  }));
  const changed = assignments.some(({ previous_unit_id, unit_id }) => previous_unit_id !== unit_id);
  const stale = query.data && original.some((unit) =>
    !unitsByItem.get(unit.order_item_id)?.some((current) => current.assigned && current.id === unit.id));
  const valid = !stale && assignments.every(({ item_id, unit_id }) =>
    unitsByItem.get(item_id)?.some((unit) => unit.id === unit_id)) &&
    new Set(assignments.map(({ unit_id }) => unit_id)).size === assignments.length;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || query.isFetching || query.isError || !changed || !valid) return;

    const markSaved = prepareAdminFormSave(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const result = await reassignOrderPhysicalUnitsAction({ orderId, assignments });
      if (!result.success) {
        setError(result.error);
        void query.refetch();
        return;
      }
      markSaved();
      await Promise.all([
        client.invalidateQueries({ queryKey: [...adminOrdersQueryKey, profile.id] }),
        invalidateProducts(),
      ]);
      toast.success('Assigned physical units updated.');
      onClose();
    } catch {
      setError('Could not confirm the unit changes. Refresh the order before retrying.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title="Change assigned units" onClose={() => { if (!saving) onClose(); }}>
      <form data-admin-edit onSubmit={save} className="space-y-4">
        <span hidden data-admin-edit-value={JSON.stringify(selection)} />
        <p className="text-sm text-muted-foreground">Choose a unit from the same variant and order branch.</p>
        {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading available units…</p>
          : query.isError ? (
            <div role="alert" className="space-y-2 text-sm text-destructive">
              <p>{query.error.message}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Retry</Button>
            </div>
          ) : stale ? (
            <p role="alert" className="text-sm text-destructive">Assigned units changed. Close this editor and open it again to refresh your selections.</p>
          ) : items.map((item) => (
            <div key={item.id} className="grid gap-3 sm:grid-cols-2">
              {assignments.filter(({ item_id }) => item_id === item.id).map((assignment, index) => (
                <OrderPhysicalUnitSelector key={assignment.previous_unit_id}
                  label={`${item.product_name} · ${item.variant_name} · Unit ${index + 1}`}
                  units={unitsByItem.get(item.id) ?? []}
                  selected={assignment.unit_id}
                  excludedIds={new Set(assignments.filter((other) => other !== assignment).map(({ unit_id }) => unit_id))}
                  disabled={saving || query.isFetching}
                  onChange={(value) => {
                    setError(null);
                    setSelection((current) => value
                      ? { ...current, [assignment.previous_unit_id]: value }
                      : Object.fromEntries(Object.entries(current).filter(([id]) => id !== assignment.previous_unit_id)));
                  }}
                  clearLabel={assignment.unit_id !== assignment.previous_unit_id &&
                    !assignments.some((other) => other.unit_id === assignment.previous_unit_id)
                    ? 'Keep original unit' : null} />
              ))}
            </div>
          ))}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} data-admin-cancel onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving} disabled={query.isFetching || query.isError || !changed || !valid}>Save changes</Button>
        </div>
      </form>
    </Modal>
  );
}