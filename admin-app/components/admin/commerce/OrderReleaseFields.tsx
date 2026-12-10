'use client';

import { DatePicker } from '@/components/ui/DatePicker';
import { Select } from '@/components/ui/Select';
import { formatOrderUnit } from '@/lib/order-unit-label';
import { getManilaDate, getManilaToday } from '@/lib/reports/order-sales-dates';
import type { OrderPhysicalUnit } from '@/data/commerce/order-physical-units';
import { resolveWheelCountFromSubcategory } from '@/lib/order-wheel-count';

export type OrderReleaseDetails = {
  orderCreatedAt: string;
  units: (OrderPhysicalUnit & { subcategory: string | null })[];
};

export function readOrderHandover(form: HTMLFormElement, units: OrderPhysicalUnit[]) {
  const fields = new FormData(form);
  return {
    confirmed: fields.has('handoverConfirmed'),
    date: String(fields.get('handoverOn') ?? '') || undefined,
    units: units.map(({ id }) => ({
      unit_id: id,
      wheel_count: Number(fields.get('wheelCount-' + id)),
    })),
  };
}

export function OrderReleaseFields({ orderCreatedAt, units }: OrderReleaseDetails) {
  const today = getManilaToday();
  return (
    <>
      <fieldset className="space-y-3 border-t pt-4">
        <legend className="pr-2 font-semibold">Physical release confirmation</legend>
        <DatePicker name="handoverOn" label="Handover date" defaultValue={today}
          min={getManilaDate(new Date(orderCreatedAt))} max={today} required />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" name="handoverConfirmed" required />
          <span>{units.length
            ? 'I confirm the assigned E-bike units were handed over to the customer.'
            : 'I confirm the order was handed over to the customer.'}</span>
        </label>
      </fieldset>
      <fieldset className="space-y-3 border-t pt-4">
        <legend className="pr-2 font-semibold">Warranty activation</legend>
        {units.length ? (
          <>
            <p className="text-sm text-muted-foreground">Verify the wheel count for each E-bike. Coverage starts on the handover date.</p>
            {units.map((unit) => {
              const wheelCount = resolveWheelCountFromSubcategory(unit.subcategory);
              return (
                <Select key={unit.id} name={'wheelCount-' + unit.id} label={formatOrderUnit(unit)}
                  defaultValue={wheelCount} helperText={wheelCount && 'Catalog subcategory ' + unit.subcategory}
                  required>
                  <option value="">Choose wheel count</option>
                  <option value="2">2 wheels (7 days)</option>
                  <option value="3">3 wheels (3 calendar months)</option>
                  <option value="4">4 wheels (3 calendar months)</option>
                </Select>
              );
            })}
          </>
        ) : <p className="text-sm text-muted-foreground">This order contains no E-bike units.</p>}
      </fieldset>
    </>
  );
}
