import { ORDER_TABS, type OrderCounts, type OrderView } from '@/lib/order-queue';

export function OrderQueueViews({ view, counts, onChange }: {
  view: OrderView;
  counts?: OrderCounts;
  onChange: (view: OrderView) => void;
}) {
  return (
    <div role="group" aria-label="Order views" className="flex w-full min-w-0 items-center gap-1.5 overflow-x-auto">
      {ORDER_TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={view === id}
          className="h-9 shrink-0 whitespace-nowrap rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          onClick={() => onChange(id)}
        >
          {label} <span className="ml-1 tabular-nums">{counts?.[id] ?? '...'}</span>
        </button>
      ))}
    </div>
  );
}
