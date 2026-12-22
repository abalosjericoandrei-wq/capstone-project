'use client';

import { AppointmentConcern } from '@/components/appointments/AppointmentConcern';
import { ChevronDown, History } from 'lucide-react';
import { OrderCoverageCards } from '@/components/admin/commerce/OrderCoverageCards';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { coverageNames as warrantyNames } from '@/components/appointments/WarrantyCoverage';
import { decideWarranty } from '@/data/appointments/warranty-coverage';
import { hasPermission, PERMISSIONS as P } from '@/lib/permissions';
import { formatWarrantyDate, formatWarrantyTimestamp } from '@/lib/service-warranty';
import type { WarrantySnapshot } from '@/types/service-warranty';

const coverageNames = { ...warrantyNames, none: 'Inspection' };

const eventNames: Record<string, string> = {
  no_issues: 'No issues found', covered_maintenance: 'Covered maintenance',
  recommend: 'Revocation recommended', revoke: 'Revocation approved', reject: 'Recommendation rejected',
  reinstate: 'Coverage reinstated', covered_repair: 'Repair covered', paid_repair: 'Claim denied · Paid repair',
  further_review: 'Further assessment', replacement_approved: 'Replacement approved',
};

const labels = {
  revoke: 'Approve and revoke',
  reject: 'Reject recommendation',
  reinstate: 'Reinstate warranty',
};
type Action = keyof typeof labels;

export function WarrantyManagement({ unit, timingNote, allowManagement = true }: { unit: WarrantySnapshot; timingNote?: string; allowManagement?: boolean }) {
  const profile = useAdminProfile();
  const client = useQueryClient();
  const [manage, setManage] = useState(false);
  const [ids, setIds] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const history = hasPermission(profile, P.warrantyHistory);
  const choices = unit.events.filter(e => allowManagement && e.reviewable && (
    (e.action === 'recommend' && hasPermission(profile, P.warrantyReview)) ||
    (e.action === 'revoke' && hasPermission(profile, P.warrantyReinstate))));
  const selected = choices.filter(e => ids.includes(e.id));
  const valid = selected.length === ids.length && selected.length > 0 && reason.trim().length >= 5;
  const review = valid && selected.every(e => e.action === 'recommend');
  const exchange = unit.exchange;
  const timeline = [
    { at: unit.start, label: unit.automatic ? 'Original handover and automatic activation' : 'Original handover' },
    ...unit.events.map(event => ({
      at: event.at, label: coverageNames[event.type] + ' · ' + (eventNames[event.action] ?? event.action), event,
    })),
    ...(exchange ? [{ at: exchange.received, label: 'Return received' }] : []),
    ...(exchange?.reserved ? [{ at: exchange.reserved, label: 'Replacement reserved' }] : []),
    ...(exchange?.completed ? [{ at: exchange.completed, label: 'Replacement issued · ' + exchange.serial }] : []),
  ].sort((a,b) => Date.parse(b.at) - Date.parse(a.at));

  async function confirm() {
    if (!action || busy || !valid || ids.length !== selected.length) return;
    setBusy(true);
    setMessage('');
    try {
      await decideWarranty(ids, action, reason.trim());
      setMessage('Warranty decision recorded.');
      setManage(false);
      setIds([]);
      setReason('');
    } catch {
      setMessage('Unable to record the decision. Check permissions and whether the recommendation has already been reviewed.');
    } finally {
      setAction(null);
      await client.invalidateQueries({
        queryKey: ['warranty-coverage'],
        predicate: query => (query.state.data as WarrantySnapshot[] | undefined)?.some(row => row.id === unit.id) ?? false,
      }, { cancelRefetch: false });
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-sm wrap-anywhere">
      <OrderCoverageCards unit={unit} />
      {timingNote && <p className="text-xs text-muted-foreground">{timingNote}</p>}
      {history && (
        <details className="group/history border-t pt-1">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md px-2 font-medium hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <History className="size-4 text-muted-foreground" aria-hidden="true" />
              Warranty history
              <ChevronDown className="ml-auto size-4 text-muted-foreground group-open/history:rotate-180" aria-hidden="true" />
            </summary>
          <ol className="divide-y">
            {timeline.map((entry, index) => {
              const event = 'event' in entry ? entry.event : null;
              return (
                <li key={index} className="space-y-1 py-2">
                  <p className="font-medium">{entry.label}</p>
                  <p>{entry.at.length === 10 ? formatWarrantyDate(entry.at) : formatWarrantyTimestamp(entry.at)}</p>
                  {event && (
                    <>
                      <p>{event.appointment} · {event.actor} · {event.previous} → {event.result}</p>
                      <p>{event.reason}</p>
                      {event.details.issue && <AppointmentConcern value={event.details.issue} />}
                      {Object.entries(event.details).map(([key, value]) => key !== 'issue' && value && (
                        <p key={key} className="whitespace-pre-wrap"><span className="capitalize text-muted-foreground">{key === 'charge' ? 'Proposed charge (PHP)' : key}</span> {value}</p>
                      ))}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </details>
      )}
      {history && unit.events.some(e => e.action === 'recommend' && !unit.events.some(r => r.parent === e.id)) && (
        <p className="text-muted-foreground">Revocation review pending. Coverage remains unchanged.</p>
      )}
      {history && choices.length > 0 && (
        <Button type="button" variant="outline" aria-expanded={manage} onClick={() => setManage(!manage)}>Manage warranty</Button>
      )}
      {manage && choices.length > 0 && (
        <fieldset disabled={busy} className="space-y-3 border-t pt-3">
          {choices.map(e => (
            <label key={e.id} className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={ids.includes(e.id)}
                onChange={event => setIds(event.target.checked ? [...ids,e.id] : ids.filter(id => id !== e.id))} />
              <span>
                <strong>{coverageNames[e.type]}</strong> · {e.action === 'recommend' ? 'Pending recommendation' : 'Revoked'} · {e.appointment}
                <br />{e.reason} {e.details.findings} {e.details.policy} {e.details.evidence}
              </span>
            </label>
          ))}
          <Textarea label="Review or reinstatement reason" required minLength={5} maxLength={1500}
            value={reason} onChange={event => setReason(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            {(['reject','revoke','reinstate'] as const).map(key =>
              (key !== 'revoke' || hasPermission(profile, P.warrantyRevoke)) &&
              (key === 'reinstate' ? choices.some(e => e.action === 'revoke') : choices.some(e => e.action === 'recommend')) && (
                <Button key={key} type="button" variant="outline" onClick={() => setAction(key)}
                  disabled={key === 'reinstate' ? !valid || !selected.every(e => e.action === 'revoke') : !review}>
                  {labels[key]}
                </Button>
              ))}
          </div>
        </fieldset>
      )}
      {message && <p role="status">{message}</p>}
      {action && (
        <ConfirmDialog open title={labels[action]} confirmLabel={labels[action]} destructive={action === 'revoke'}
          loading={busy} onConfirm={confirm} onOpenChange={open => { if (!open && !busy) setAction(null); }}
          description={unit.serial + ' · ' + selected.map(e => coverageNames[e.type]).join(', ') + '. ' +
            (action === 'revoke' ? 'Confirm the documented policy violation. This withdraws the selected coverage.' :
              action === 'reject' ? 'Coverage will remain unchanged.' : 'Original expiration dates still apply.')} />
      )}
    </div>
  );
}
