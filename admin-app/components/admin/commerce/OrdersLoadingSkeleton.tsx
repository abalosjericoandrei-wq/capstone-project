export function OrdersLoadingSkeleton() {
  return (
    <section className="divide-y rounded-xl border bg-card" aria-busy="true" aria-label="Order results">
      <p className="sr-only" role="status">Loading orders</p>
      {[0, 1, 2, 3].map(row => (
        <div key={row} className="flex items-center justify-between gap-4 px-3 py-3" aria-hidden="true">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-28 max-w-full animate-pulse rounded bg-muted" />
            <div className="h-3 w-40 max-w-full animate-pulse rounded bg-muted" />
          </div>
          <div className="hidden h-4 w-32 animate-pulse rounded bg-muted sm:block" />
          <div className="h-8 w-24 shrink-0 animate-pulse rounded-md bg-muted" />
        </div>
      ))}
    </section>
  );
}
