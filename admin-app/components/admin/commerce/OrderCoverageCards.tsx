import { coverageDuration, coverageNames } from '@/components/appointments/WarrantyCoverage';
import { formatWarrantyDate, formatWarrantyTimestamp } from '@/lib/service-warranty';
import type { WarrantySnapshot } from '@/types/service-warranty';
import { ProductStatus } from './ProductTable';

export function OrderCoverageCards({ unit }: { unit: WarrantySnapshot }) {
  return (
    <div className="grid gap-2 @lg:grid-cols-2">
      {unit.coverages.map(row => {
        const revoked = row.status === 'Revoked';
        const event = revoked && unit.events.find(e => e.type === row.type && e.action === 'revoke');
        return (
          <section key={row.type} className="min-w-0 space-y-2 rounded-lg border bg-background p-3">
            <h5 className="font-semibold leading-5 @lg:min-h-10">{coverageNames[row.type]} warranty</h5>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span>{coverageDuration(row.type, unit.wheels)}</span>
              <ProductStatus positive={row.status === 'Active'} destructive={revoked}>{row.status}</ProductStatus>
            </div>
            <dl className="space-y-1 text-xs">
              <div className="flex flex-wrap justify-between gap-x-2">
                <dt className="text-muted-foreground">Start date</dt>
                <dd>{formatWarrantyDate(unit.start)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-2">
                <dt className="text-muted-foreground">Expiration date</dt>
                <dd>{formatWarrantyDate(row.deadline)}</dd>
              </div>
            </dl>
            {revoked && (
              <div className="space-y-1 border-t pt-2 text-xs">
                {row.revoked && <p>Revoked {formatWarrantyTimestamp(row.revoked)}</p>}
                {event && (
                  <>
                    <p>{event.reason}</p>
                    <p className="text-muted-foreground">{[event.appointment, event.actor].filter(Boolean).join(' · ')}</p>
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
