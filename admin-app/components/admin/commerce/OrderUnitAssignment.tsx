'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { ChangeOrderUnitsDialog } from '@/components/admin/commerce/ChangeOrderUnitsDialog';
import { OrderPhysicalUnitSelector } from '@/components/admin/commerce/OrderPhysicalUnitSelector';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { getOrderPhysicalUnitsAction } from '@/data/actions/order-physical-units';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';
import { formatOrderUnit } from '@/lib/order-unit-label';
import type { StaffOrder } from '@/data/commerce/admin-orders';

export function orderDocumentsApproved(order: StaffOrder) {
  if (order.order_source !== 'online') return true;
  const ids = order.documents.filter(({ kind }) => kind === 'identity');
  const needsId = order.items.some(({ product_type }) => product_type === 'ebike');
  const needsProof = order.payment_method === 'online' || order.home_credit_downpayment_due_minor > 0;
  return (!needsId || (ids.length > 0 && ids.every(({ verification_status }) => verification_status === 'approved'))) &&
    (!needsProof || order.documents.some(({ kind, verification_status }) =>
      kind === 'payment_proof' && verification_status === 'approved'));
}

export function useOrderUnitAssignment(order: StaffOrder, canManage: boolean) {
  const profile = useAdminProfile();
  const items = order.items.filter(({ product_type }) => product_type === 'ebike');
  const picking = canManage && order.order_source === 'online' && order.status === 'awaiting_confirmation' && items.length > 0;
  const showAssigned = items.length > 0 && (order.status === 'confirmed' || order.status === 'completed');
  const [selected, setSelected] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: [...adminOrdersQueryKey, profile.id, 'physical-units', profile.branch_id, profile.is_full_access, order.id, order.branch_id, order.status, picking],
    enabled: picking || showAssigned,
    queryFn: async () => {
      const result = await getOrderPhysicalUnitsAction({ orderId: order.id, includeAvailable: picking });
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
  });
  const units = query.data ?? [];
  const slots = picking ? items.flatMap((item) => Array.from({ length: item.quantity }, (_, index) => ({
    item, index, key: item.id + ':' + index,
  }))) : [];
  const assignments = slots.flatMap(({ item, key }) => {
    const unitId = selected[key];
    return units.some((unit) => !unit.assigned && unit.id === unitId && unit.order_item_id === item.id)
      ? [{ item_id: item.id, unit_id: unitId }]
      : [];
  });
  const complete = !picking || (assignments.length === slots.length &&
    new Set(assignments.map(({ unit_id }) => unit_id)).size === slots.length);
  const canChangeUnits = canManage && order.status === 'confirmed' && !order.completed_at &&
    items.length > 0 && items.every((item) =>
      units.filter((unit) => unit.assigned && unit.order_item_id === item.id).length === item.quantity);
  return { items, picking, showAssigned, selected, setSelected, query, units, slots, assignments, complete,
    canChangeUnits, orderId: order.id };
}

export function OrderUnitAssignment({ state, disabled }: {
  state: ReturnType<typeof useOrderUnitAssignment>;
  disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  if (!state.picking && !state.showAssigned) return null;
  const available = (itemId: string) => state.units.filter((unit) => !unit.assigned && unit.order_item_id === itemId);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{state.picking ? 'Unit Assignment' : 'Assigned physical units'}</h3>
        {state.canChangeUnits && (
          <Button type="button" size="sm" variant="outline" disabled={disabled || state.query.isError}
            onClick={() => setEditing(true)}>Change unit</Button>
        )}
      </div>
      {editing && state.canChangeUnits && (
        <ChangeOrderUnitsDialog orderId={state.orderId} items={state.items} assigned={state.units}
          onClose={() => setEditing(false)} />
      )}
      {state.query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">Loading physical units…</p>
      ) : state.query.isError ? (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{state.query.error.message}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void state.query.refetch()}>Retry</Button>
        </div>
      ) : state.picking ? (
        <form data-admin-edit className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
          <span hidden data-admin-edit-value={JSON.stringify(state.selected)} />
          {state.slots.map(({ item, index, key }) => {
            const selected = state.selected[key] ?? '';
            const used = new Set(Object.entries(state.selected).filter(([slot]) => slot !== key).map(([, id]) => id));
            return (
              <OrderPhysicalUnitSelector key={key}
                label={`${item.product_name} · ${item.variant_name} · Unit ${index + 1}`}
                units={available(item.id)} selected={selected} excludedIds={used} disabled={disabled}
                onChange={(value) => state.setSelected((current) => value
                  ? { ...current, [key]: value }
                  : Object.fromEntries(Object.entries(current).filter(([slot]) => slot !== key)))} />
            );
          })}
        </form>
      ) : state.units.length ? (
        <ul className="space-y-1 text-sm">
          {state.units.map((unit) => (
            <li key={unit.id} className="break-words">
              {state.items.find((item) => item.id === unit.order_item_id)?.product_name} · {formatOrderUnit(unit)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No assigned units are recorded for this order.</p>
      )}
    </section>
  );
}