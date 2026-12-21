import type { ReactNode } from 'react';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { LiveUpdatesStatus } from '@/components/realtime/LiveUpdatesStatus';

export function OrdersPageHeader({ connected, action }: { connected?: boolean; action?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <AdminPageHeader eyebrow="Sales & Inventory" title="Orders" subtitle="Manage online orders and completed walk-in sales. Online order stock is deducted atomically on confirmation." />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        {connected !== undefined && <LiveUpdatesStatus connected={connected} />}
        {action}
      </div>
    </header>
  );
}