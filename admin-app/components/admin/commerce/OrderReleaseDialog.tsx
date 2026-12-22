'use client';

import { resolveWheelCountFromSubcategory } from '@/lib/order-wheel-count';
import { useState } from 'react';
import { HomeCreditOrderCompletionForm } from '@/components/admin/commerce/HomeCreditOrderCompletionForm';
import { ORDER_RELEASE_LABEL, OrderCollectionForm } from '@/components/admin/commerce/OrderCompletionPaymentForm';
import type { useOrderUnitAssignment } from '@/components/admin/commerce/OrderUnitAssignment';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import type { StaffOrder } from '@/data/commerce/admin-orders';

export function OrderReleaseDialog({ order, storeDue, unitAssignment, onClose, onComplete }: {
  order: StaffOrder;
  storeDue: number;
  unitAssignment: ReturnType<typeof useOrderUnitAssignment>;
  onClose: () => void;
  onComplete: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const homeCredit = order.payment_method === 'home_credit';
  const units = unitAssignment.units.filter(({ assigned }) => assigned);
  const needsUnits = unitAssignment.items.length > 0;
  const loading = needsUnits && unitAssignment.query.isPending;
  const unitError = needsUnits && unitAssignment.query.isError;
  const unitsMatch = unitAssignment.items.every((item) =>
    units.filter((unit) => unit.order_item_id === item.id).length === item.quantity);
  const subcategories = new Map(unitAssignment.items.map((item) => [item.id, item.product?.subcategory]));
  const release = {
    units: units.map((unit) => ({ ...unit, wheels: resolveWheelCountFromSubcategory(subcategories.get(unit.order_item_id)) })),
  };

  const missingWheels = release.units.filter(unit => !unit.wheels);

  return (
    <Modal open title={homeCredit ? 'Enter Home Credit & Release Unit' : ORDER_RELEASE_LABEL}
      onClose={() => { if (!busy) onClose(); }}>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading assigned units...</p>
        : unitError ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">Could not load assigned units.</p>
            <Button type="button" variant="outline" onClick={() => void unitAssignment.query.refetch()}>Retry</Button>
          </div>
        ) : !unitsMatch ? (
          <p role="alert" className="text-sm text-destructive">The assigned unit count does not match the order. Check the stock reservation before completing release.</p>
        ) : missingWheels.length ? (
          <p role="alert" className="text-sm text-destructive wrap-anywhere">
            Set the product subcategory to 2 Wheels, 3 Wheels or 4 Wheels before release.
            Affected serials: {missingWheels.map(unit => unit.serial_number).join(', ')}.
          </p>
        ) : homeCredit ? (
          <HomeCreditOrderCompletionForm orderId={order.id} totalMinor={order.total_minor}
            release={release} onBusyChange={setBusy} onCancel={onClose} onComplete={onComplete} />
        ) : (
          <OrderCollectionForm orderId={order.id} balanceDueMinor={storeDue}
            pickupCard={Boolean(order.pickup_card_payment_name)} release={release}
            onBusyChange={setBusy} onCancel={onClose} onComplete={onComplete} />
        )}
    </Modal>
  );
}
