import type { ReactNode } from "react";

export function CancellationReason({ reason, children }: { reason?: string | null; children?: ReactNode }) {
  if (!reason && !children) return null;

  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm">
      <p className="font-medium">{reason ? "Cancellation reason" : "Order cancelled"}</p>
      {reason && <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{reason}</p>}
      {children}
    </div>
  );
}
