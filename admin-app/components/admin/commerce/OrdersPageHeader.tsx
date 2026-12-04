import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { LiveUpdatesStatus } from '@/components/realtime/LiveUpdatesStatus';

export function OrdersPageHeader({ connected }: { connected?: boolean }) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <AdminPageHeader eyebrow="Sales & Inventory" title="Orders" subtitle="Manage online orders and completed walk-in sales. Online order stock is deducted atomically on confirmation." />
      </div>
      {connected !== undefined && <LiveUpdatesStatus connected={connected} />}
    </header>
  );
}