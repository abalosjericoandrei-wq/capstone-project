import Link from 'next/link';
import { formatWarrantyDate, formatWarrantyTimestamp } from '@/lib/service-warranty';
import type { Coverage, WarrantySnapshot } from '@/types/service-warranty';

export const coverageNames: Record<Coverage, string> = {
  replacement: 'Replacement & battery',
  maintenance: 'Maintenance',
};

export function coverageDuration(type: Coverage, wheels: number) {
  return type === 'maintenance' ? '2 years' : wheels === 2 ? '7 days' : '3 months';
}

export function WarrantyCoverage({ unit, customer = false }: { unit: WarrantySnapshot; customer?: boolean }) {
  return (
    <div className="grid gap-3 text-sm sm:grid-cols-2">
      {unit.coverages.map(row => {
        const event = unit.events.find(e => e.type === row.type && e.action === 'revoke');
        const duration = coverageDuration(row.type, unit.wheels);
        return (
          <div key={row.type} className="space-y-1">
            <h4 className="font-medium">{coverageNames[row.type]} warranty</h4>
            <p className="text-muted-foreground">{duration} · {formatWarrantyDate(unit.start)} – {formatWarrantyDate(row.deadline)}</p>
            <p className={row.status === 'Revoked' ? 'text-destructive' : row.status === 'Active' ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
              {row.status}{row.revoked && ' · ' + formatWarrantyTimestamp(row.revoked)}
            </p>
            {row.revoked && customer && <p>This coverage was withdrawn after assessment. <Link className="underline" prefetch={false} href="/#branches">Contact your branch</Link> for details.</p>}
            {row.revoked && !customer && event && <p>{event.reason} · {event.appointment} · {event.actor}</p>}
          </div>
        );
      })}
    </div>
  );
}
