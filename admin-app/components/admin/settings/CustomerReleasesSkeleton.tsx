function FieldSkeleton({ tall = false, file = false }: { tall?: boolean; file?: boolean }) {
  return (
    <div className="space-y-2">
      <div className="h-4 w-32 max-w-full rounded bg-muted" />
      <div className={`${tall ? 'h-24' : 'h-11'} rounded-md bg-muted`} />
      {file && <div className="h-3 w-64 max-w-full rounded bg-muted" />}
    </div>
  );
}

export function CustomerReleasesSkeleton({ canApprove }: { canApprove: boolean }) {
  return (
    <div className="space-y-6" aria-busy="true">
      <p role="status" className="sr-only">Loading customer releases</p>
      <div aria-hidden="true" className="grid animate-pulse items-start gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
          <div className="h-7 w-48 max-w-full rounded bg-muted" />
          <FieldSkeleton />
          <FieldSkeleton file />
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: canApprove ? 4 : 3 }, (_, index) => <FieldSkeleton key={index} />)}
          </div>
          <FieldSkeleton tall />
          <div className="h-11 w-52 max-w-full rounded-md bg-muted" />
          <div className="h-11 w-40 max-w-full rounded-md bg-muted" />
        </div>
        <div className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
          <div className="h-7 w-56 max-w-full rounded bg-muted" />
          <ul className="grid gap-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map((index) => (
              <li key={index} className="min-w-0 overflow-hidden rounded-xl border">
                <div className="aspect-[4/3] bg-muted" />
                <div className="space-y-2 p-3">
                  <div className="flex flex-wrap gap-2">
                    <div className="h-6 w-20 rounded-full bg-muted" />
                    <div className="h-6 w-24 rounded-full bg-muted" />
                  </div>
                  <div className="h-5 w-32 max-w-full rounded bg-muted" />
                  <div className="h-4 w-40 max-w-full rounded bg-muted" />
                  {canApprove && <div className="h-4 w-24 rounded bg-muted" />}
                  <div className="flex flex-wrap gap-2">
                    {(canApprove ? ['w-20', 'w-12', 'w-14'] : ['w-14']).map((width) => (
                      <div key={width} className={`h-9 rounded-md bg-muted ${width}`} />
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
