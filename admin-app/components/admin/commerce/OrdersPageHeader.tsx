import type { ReactNode } from 'react';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { LiveUpdatesStatus } from '@/components/realtime/LiveUpdatesStatus';

export function OrdersPageHeader({ connected, action }: { connected?: boolean; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-[1_1_28rem]">
        <AdminPageHeader eyebrow="Sales & Inventory" title="Orders" subtitle="Manage online orders and completed walk-in sales. Online order stock is deducted atomically on confirmation." />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {connected !== undefined && <LiveUpdatesStatus connected={connected} />}
        {action}
      </div>
    </header>
  );
}