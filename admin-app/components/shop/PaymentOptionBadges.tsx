import { Check } from "lucide-react";

export function PaymentOptionBadges({ compact = false, labels }: { compact?: boolean; labels: string[] }) {
  return (
    <ul
      aria-label="Payment and installment options"
      className={compact ? "flex flex-wrap gap-1.5" : "flex flex-wrap gap-2"}
    >
      {labels.map((label) => (
        <li
          key={label}
          className={`inline-flex items-center gap-1.5 border bg-card [overflow-wrap:anywhere] text-xs font-medium text-card-foreground ${compact ? "rounded-md px-2.5 py-1" : "rounded-full px-3 py-1.5"}`}
        >
          <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
          <span className="min-w-0">{label}</span>
        </li>
      ))}
    </ul>
  );
}
