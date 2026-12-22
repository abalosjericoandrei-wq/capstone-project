'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { getOrderWarrantyUnitsAction } from '@/data/actions/service-warranty';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';
import { formatWarrantyDate } from '@/lib/service-warranty';
import { useCoverage } from '@/data/appointments/warranty-coverage';
import { WarrantyManagement } from '@/components/admin/appointments/WarrantyManagement';

export function OrderWarrantyHandover({ orderId, showHandover, receiptAction }: {
  orderId: string;
  showHandover: boolean;
  receiptAction: ReactNode;
}) {
  const profile = useAdminProfile();
  const query = useQuery({
    queryKey: [...adminOrdersQueryKey, profile.id, 'warranty', profile.branch_id, profile.is_full_access, orderId],
    enabled: showHandover,
    retry: false,
    queryFn: async () => {
      const result = await getOrderWarrantyUnitsAction(orderId);
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
  });
  const coverage = useCoverage('order', orderId, profile.id, showHandover);
  return (
    <>
      {showHandover && (
        <section className="space-y-2 border-t pt-4 text-sm">
          <h3 className="font-semibold">Warranty information</h3>
          {query.isPending && <p role="status">Loading warranty information…</p>}
          {query.isError && (
            <div className="flex items-center gap-2">
              <p role="alert">Could not load handovers.</p>
              <Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
            </div>
          )}
          {query.data?.length === 0 && <p>No serialized bikes found. Contact an administrator.</p>}
          {!!query.data?.length && query.data.every(unit => unit.automatic) && (
            <p className="text-muted-foreground">Warranty coverage started automatically when the order was completed.</p>
          )}
          {coverage.isError && <p role="alert">Unable to load current coverage. <button type="button" className="underline" onClick={() => void coverage.refetch()}>Retry</button></p>}
          <ul className="space-y-3 wrap-anywhere">
            {query.data?.map(unit => {
              const current = coverage.data?.find(item => item.id === unit.unit_id);
              return (
                <li key={unit.unit_id} className="@container space-y-3 rounded-xl border bg-card p-3">
                  <h4 className="font-semibold">{[unit.model, unit.variant].filter(Boolean).join(' · ')}</h4>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 @lg:grid-cols-4">
                    {[
                      ['Wheel count', unit.wheel_count],
                      ['Serial number', unit.serial],
                      ['Motor number', unit.motor],
                      ['Original handover', unit.handover_on && formatWarrantyDate(unit.handover_on)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="font-medium">{value || 'Not recorded'}</dd>
                      </div>
                    ))}
                  </dl>
                  {unit.handover_on ? (
                    current && <WarrantyManagement unit={current} orderDrawer />
                  ) : <p>Missing handover. Ask an administrator to verify the original sale.</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <footer className="mt-4 flex justify-end border-t border-border/60 pt-4">{receiptAction}</footer>
    </>
  );
}
