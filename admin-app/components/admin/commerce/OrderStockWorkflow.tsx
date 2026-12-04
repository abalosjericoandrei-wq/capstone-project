'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useRevealOrderAction } from '@/components/admin/commerce/useRevealOrderAction';
import type { OrderDetailsPanel } from '@/components/admin/commerce/OrderDetailsPanel';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import {
  listOrderTransferBranchesAction,
  releaseOrderReservationAction,
  transferOrderBranchAction,
} from '@/data/actions/order-stock-workflow';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';

type PanelProps = Parameters<typeof OrderDetailsPanel>[0];
type WorkflowProps = Pick<PanelProps, 'order' | 'busyAction' | 'onUpdateOrder'> & { disabled: boolean };

export function OrderStockWorkflow({ order, busyAction, disabled, onUpdateOrder }: WorkflowProps) {
  const [panel, setPanel] = useState<'release' | 'transfer' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reserved = order.status === 'confirmed';
  const unconfirmed = order.status === 'awaiting_confirmation' || order.status === 'awaiting_payment';
  if (!reserved && !unconfirmed) return null;

  const close = () => {
    setPanel(null);
    setError(null);
  };

  async function release() {
    setError(null);
    const failure = await onUpdateOrder(releaseOrderReservationAction, 'release');
    if (failure) setError(failure);
    else close();
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Stock reservation & branch</h3>
        <div className="flex flex-wrap gap-2">
          {reserved && (
            <Button type="button" size="sm" variant="outline" disabled={disabled}
              aria-expanded={panel === 'release'} onClick={() => { setError(null); setPanel('release'); }}>
              Release reserved stock
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={disabled || reserved}
            aria-expanded={panel === 'transfer'}
            aria-describedby={reserved ? `transfer-stock-hint-${order.id}` : undefined}
            onClick={() => { setError(null); setPanel('transfer'); }}>
            Transfer branch
          </Button>
        </div>
      </div>
      {reserved && (
        <p id={`transfer-stock-hint-${order.id}`} className="text-sm text-muted-foreground">
          Release reserved stock first before transferring to another branch.
        </p>
      )}
      {reserved && panel === 'release' && (
        <ReleaseStockPrompt branchName={order.branch_name} error={error} disabled={disabled}
          busy={busyAction === 'release'} onConfirm={release} onCancel={close} />
      )}
      {unconfirmed && panel === 'transfer' && (
        <TransferBranchForm key={order.id + ':' + order.branch_id}
          order={order} disabled={disabled} busy={busyAction === 'transfer'}
          onUpdateOrder={onUpdateOrder} onCancel={close} />
      )}
    </section>
  );
}

function ReleaseStockPrompt({ branchName, disabled, busy, error, onConfirm, onCancel }: {
  branchName: string;
  disabled: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}) {
  const ref = useRevealOrderAction<HTMLDivElement>();
  return (
    <div ref={ref} className="scroll-mt-20 space-y-3 rounded-lg border bg-background/60 p-3">
      <p className="text-sm">
        Return the reserved stock to {branchName || 'the current branch'} and move the order back to Needs attention?
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={disabled} data-order-action-focus onClick={onCancel}>Cancel</Button>
        <Button type="button" loading={busy} disabled={disabled} onClick={() => void onConfirm()}>Confirm stock release</Button>
      </div>
    </div>
  );
}

function TransferBranchForm({ order, disabled, busy, onUpdateOrder, onCancel }: {
  order: PanelProps['order'];
  disabled: boolean;
  busy: boolean;
  onUpdateOrder: PanelProps['onUpdateOrder'];
  onCancel: () => void;
}) {
  const profile = useAdminProfile();
  const [targetBranchId, setTargetBranchId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const options = useQuery({
    queryKey: [...adminOrdersQueryKey, profile.id, 'transfer-branches', profile.branch_id, profile.is_full_access, order.id, order.branch_id],
    queryFn: async () => {
      const result = await listOrderTransferBranchesAction(order.id);
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    retry: false,
    refetchOnMount: 'always',
  });
  const branches = options.data ?? [];
  const valid = branches.some(({ id }) => id === targetBranchId);
  const ref = useRevealOrderAction<HTMLFormElement>(!options.isPending);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || options.isError || !valid) return;
    setError(null);
    const markSaved = prepareAdminFormSave(event.currentTarget);
    const failure = await onUpdateOrder(transferOrderBranchAction, 'transfer', { targetBranchId, reason });
    if (failure) setError(failure);
    else {
      markSaved();
      onCancel();
    }
  }

  return (
    <form ref={ref} data-admin-edit onSubmit={submit} className="scroll-mt-20 space-y-3 rounded-lg border bg-background/60 p-3">
      <p className="text-sm">Current branch: <strong>{order.branch_name || 'Unassigned'}</strong></p>
      <p className="text-sm text-muted-foreground">
        This moves the order to the destination branch for processing. Use Stock Transfer in Products &amp; stock to move inventory between branches.
      </p>
      {options.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading destination branches…</p>
        : options.isError ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">{options.error.message}</p>
            <Button type="button" size="sm" variant="outline" data-order-action-focus onClick={() => void options.refetch()}>Retry</Button>
          </div>
        ) : branches.length ? (
          <Select label="Destination branch" value={targetBranchId} onValueChange={setTargetBranchId} disabled={disabled} required>
            <option value="" disabled>Choose a destination branch</option>
            {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </Select>
        ) : <p role="status" className="text-sm text-muted-foreground">No other active branches are available.</p>}
      <Textarea label="Reason (optional)" value={reason} onChange={(event) => setReason(event.target.value)}
        maxLength={500} disabled={disabled || !branches.length} rows={2} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" data-admin-cancel disabled={disabled} onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={busy} disabled={disabled || options.isError || !valid}>Confirm transfer</Button>
      </div>
    </form>
  );
}