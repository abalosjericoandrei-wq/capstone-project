import { ORDER_TABS, type OrderCounts, type OrderView } from '@/lib/order-queue';

export function OrderQueueViews({ view, counts, onChange }: {
  view: OrderView;
  counts?: OrderCounts;
  onChange: (view: OrderView) => void;
}) {
  return (
    <div role="group" aria-label="Order views" className="flex w-full min-w-0 flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap">
      {ORDER_TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={view === id}
          className="h-10 shrink-0 whitespace-nowrap rounded-full border bg-card px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary"
          onClick={() => onChange(id)}
        >
          {label} <span className="ml-1 tabular-nums">{counts?.[id] ?? "..."}</span>
        </button>
      ))}
    </div>
  );
}
