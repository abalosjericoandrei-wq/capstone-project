import { LiveUpdatesStatus } from '@/components/realtime/LiveUpdatesStatus';

export function OrdersPageHeader({ connected }: { connected?: boolean }) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">Commerce</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Orders</h1>
        <p className="mt-2 text-sm text-muted-foreground">Manage online orders and completed walk-in sales. Online order stock is deducted atomically on confirmation.</p>
      </div>
      {connected !== undefined && <LiveUpdatesStatus connected={connected} />}
    </header>
  );
}