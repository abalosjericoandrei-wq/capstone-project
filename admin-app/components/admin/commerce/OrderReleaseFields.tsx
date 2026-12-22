'use client';

import { formatOrderUnit } from '@/lib/order-unit-label';
import type { OrderPhysicalUnit } from '@/data/commerce/order-physical-units';
import type { resolveWheelCountFromSubcategory } from '@/lib/order-wheel-count';

export type OrderReleaseDetails = {
  units: (OrderPhysicalUnit & { wheels: ReturnType<typeof resolveWheelCountFromSubcategory> })[];
};

export function readOrderHandover(form: HTMLFormElement, units: OrderReleaseDetails['units']) {
  return {
    confirmed: new FormData(form).has('handoverConfirmed'),
    units: units.map(({ id, wheels }) => ({ unit_id: id, wheel_count: Number(wheels) })),
  };
}

export function OrderReleaseFields({ units }: OrderReleaseDetails) {
  return (
    <fieldset className="space-y-3 border-t pt-4">
      <legend className="pr-2 font-semibold">Physical release confirmation</legend>
      {units.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">Check each unit before release. Completing the sale automatically starts warranty coverage.</p>
          <ul className="space-y-1 text-sm wrap-anywhere">
            {units.map(unit => <li key={unit.id}>{formatOrderUnit(unit)} · {unit.wheels} wheels</li>)}
          </ul>
        </>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" name="handoverConfirmed" required />
        <span>I confirm the customer received the order.</span>
      </label>
    </fieldset>
  );
}
