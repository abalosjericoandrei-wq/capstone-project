import Link from "next/link";
import { AuditActionBadge } from "@/components/audit/AuditActionBadge";
import {
  formatAuditDate,
  getAuditFieldChanges,
  shortAuditId,
} from "@/lib/audit";
import type { AuditLog } from "@/types/database";

interface AuditLogCardsProps {
  logs: AuditLog[];
  canClear: boolean;
  allSelected: boolean;
  selectedIds: string[];
  toggleAll: (checked: boolean) => void;
  toggleOne: (id: string, checked: boolean) => void;
  detailHref: (id: string) => string;
}

export function AuditLogCards({
  logs,
  canClear,
  allSelected,
  selectedIds,
  toggleAll,
  toggleOne,
  detailHref,
}: AuditLogCardsProps) {
  return (
    <div className="min-w-0 space-y-3 xl:hidden">
      {canClear && (
        <label className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(event) => toggleAll(event.target.checked)}
            className="size-4 shrink-0 rounded border-input accent-primary"
          />
          Select all on this page
        </label>
      )}
      <ul className="space-y-3">
        {logs.map((log) => {
          const changeCount = getAuditFieldChanges(
            log.old_data,
            log.new_data,
            log.action,
          ).length;

          return (
            <li
              key={log.id}
              className="min-w-0 space-y-3 rounded-xl border bg-card p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                {canClear && (
                  <input
                    type="checkbox"
                    aria-label={`Select audit record ${shortAuditId(log.id)}`}
                    checked={selectedIds.includes(log.id)}
                    onChange={(event) =>
                      toggleOne(log.id, event.target.checked)
                    }
                    className="size-4 shrink-0 rounded border-input accent-primary"
                  />
                )}
                <AuditActionBadge action={log.action} />
                <p className="min-w-0 text-sm font-medium capitalize [overflow-wrap:anywhere]">
                  {log.table_name}
                </p>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">When</dt>
                  <dd>
                    <time dateTime={log.created_at}>
                      {formatAuditDate(log.created_at)}
                    </time>
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Actor</dt>
                  <dd className="[overflow-wrap:anywhere]">
                    {log.actor_email ?? "System"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Record</dt>
                  <dd className="break-all font-mono text-xs">
                    {log.record_id ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Changes</dt>
                  <dd>
                    {changeCount} field{changeCount === 1 ? "" : "s"}
                  </dd>
                </div>
              </dl>
              <Link
                prefetch={true}
                href={detailHref(log.id)}
                className="inline-flex text-sm font-medium text-primary hover:underline"
              >
                View changes
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
