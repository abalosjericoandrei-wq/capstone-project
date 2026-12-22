'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { getOrderWarrantyUnitsAction } from '@/data/actions/service-warranty';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';
import { WarrantyUnitPanel } from '@/components/admin/appointments/WarrantyUnitPanel';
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
          {query.data?.length === 0 && <p>Physical unit records are unavailable. Verify the original order and unit identifiers.</p>}
          {!!query.data?.length && query.data.every(unit => unit.automatic) && (
            <p className="text-muted-foreground">Warranty coverage started automatically when the order was completed.</p>
          )}
          {coverage.isError && <p role="alert">Unable to load current coverage. <button type="button" className="underline" onClick={() => void coverage.refetch()}>Retry</button></p>}
          <ul className="space-y-3 wrap-anywhere">
            {query.data?.map((unit,index) => {
              const current = coverage.data?.find(item => item.id === unit.unit_id);
              return (
                <li key={unit.unit_id ?? index}>
                  <WarrantyUnitPanel model={unit.model} variant={unit.variant} serial={unit.serial}
                    motor={unit.motor} wheels={unit.wheel_count} start={unit.handover_on}>
                    {unit.pending && unit.identifiers && <p>Original identifiers: {unit.identifiers}</p>}
                    {unit.pending ? (
                      <p className="text-muted-foreground">{unit.pending}. Coverage is unverified. Review the original documents in Historical data.</p>
                    ) : unit.handover_on ? (
                      current && <WarrantyManagement unit={current} />
                    ) : <p>Missing handover. Ask an administrator to verify the original sale.</p>}
                  </WarrantyUnitPanel>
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
