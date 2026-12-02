import Link from 'next/link';
import type { AuditReferences } from '@/data/audit/detail-references';
import { auditSnapshot, formatAuditValue, getAuditFieldChanges, humanizeField, isAuditReference } from '@/lib/audit';
import type { AuditLog, Json } from '@/types/database';

function ChangeValue({ value, field, references }: {
  value: Json | undefined;
  field: string;
  references: AuditReferences;
}) {
  const reference = isAuditReference(value) ? references[value] : undefined;
  if (reference?.href) return <Link href={reference.href} className="text-primary underline">{reference.label}</Link>;
  return reference?.label ?? formatAuditValue(value, field);
}

export function AuditChanges({ log, references }: { log: AuditLog; references: AuditReferences }) {
  const snapshot = { ...auditSnapshot(log.old_data), ...auditSnapshot(log.new_data) };
  const actor = (log.actor_id && references[log.actor_id]?.label) || log.actor_email || (log.actor_id ? 'Unknown staff member' : 'System');
  const record = (log.record_id && references[log.record_id]?.label)
    || (typeof snapshot.order_number === 'string' && formatAuditValue(snapshot.order_number))
    || (typeof snapshot.appointment_number === 'string' && formatAuditValue(snapshot.appointment_number));
  const verb = log.action === 'insert' ? 'created' : log.action === 'delete' ? 'deleted' : 'updated';
  const subject = log.table_name === 'orders' ? 'Order'
    : log.table_name === 'service_appointments' ? 'Service appointment'
      : 'An entry in ' + humanizeField(log.table_name).toLowerCase();
  const branch = typeof snapshot.branch_id === 'string' ? references[snapshot.branch_id]?.label : undefined;
  const summary = log.table_name === 'inventory_movements' && typeof snapshot.quantity_delta === 'number'
    ? `Stock changed by ${formatAuditValue(snapshot.quantity_delta, 'quantity_delta')}${branch ? ' at ' + branch : ''}${snapshot.movement_type ? ' (' + formatAuditValue(snapshot.movement_type, 'movement_type') + ')' : ''}`
    : log.action === 'clear' ? `Audit logs were cleared by ${actor}`
      : `${subject}${record ? ' ' + record : ''} was ${verb} by ${actor}`;
  const changes = getAuditFieldChanges(log.old_data, log.new_data, log.action, true)
    .filter(({ key }) => key !== 'id');

  return (
    <section aria-labelledby="changes-heading" className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
      <h2 id="changes-heading" className="text-lg font-semibold">Changes</h2>
      <p className="rounded-lg bg-muted p-3 text-sm font-medium [overflow-wrap:anywhere]">{summary}</p>
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No field changes were recorded for this entry.</p>
      ) : (
        <dl className="divide-y">
          {changes.map(({ key, label, oldValue, newValue }) => (
            <div key={key} className="grid gap-2 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <dt className="text-sm font-medium [overflow-wrap:anywhere]">{label}</dt>
              <dd className="grid gap-2 whitespace-pre-wrap text-sm [overflow-wrap:anywhere] sm:grid-cols-2">
                {log.action === 'update' ? (
                  <>
                    <div className="text-muted-foreground">
                      <span className="block text-xs font-medium">Previous</span>
                      <ChangeValue value={oldValue} field={key} references={references} />
                    </div>
                    <div>
                      <span className="block text-xs font-medium text-muted-foreground">Updated</span>
                      <ChangeValue value={newValue} field={key} references={references} />
                    </div>
                  </>
                ) : (
                  <ChangeValue value={log.action === 'delete' || log.action === 'clear' ? oldValue : newValue} field={key} references={references} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
