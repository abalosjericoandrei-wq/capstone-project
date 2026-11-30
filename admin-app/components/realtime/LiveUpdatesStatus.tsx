export function LiveUpdatesStatus({ connected }: { connected: boolean }) {
  return (
    <p className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" role="status">
      {connected && <span className="size-2 rounded-full bg-success" aria-hidden="true" />}
      {connected ? 'Live updates on' : 'Reconnecting to live updates…'}
    </p>
  );
}