import type { ReactNode } from 'react';
import { formatWarrantyDate } from '@/lib/service-warranty';

type UnitProps = {
  model: string | null;
  variant?: string | null;
  serial: string | null;
  motor?: string | null;
  wheels?: number | null;
  start?: string | null;
  order?: string | null;
  verification?: string;
  children: ReactNode;
};

export function WarrantyUnitPanel({ model, variant, serial, motor, wheels, start, order, verification, children }: UnitProps) {
  const fields: [string, string | number | null | undefined][] = [
    ['Serial number', serial],
    ['Original handover', start && formatWarrantyDate(start)],
  ];
  if (order) fields.push(['Original order', order]);
  if (motor !== undefined) fields.push(['Motor number', motor]);
  if (wheels != null || !verification) fields.push(['Wheel count', wheels]);

  return (
    <div className="@container space-y-3 rounded-xl border bg-card p-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{[model, variant].filter(Boolean).join(' · ') || 'E-bike'}</h4>
        {verification && <span className="text-xs font-medium text-muted-foreground">{verification}</span>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 @lg:grid-cols-4">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value ?? 'Not recorded'}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}
