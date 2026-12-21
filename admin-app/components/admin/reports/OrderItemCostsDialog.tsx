'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { markAdminFormSaved } from '@/components/admin/admin-edit-form-state';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { getOrderItemCostsAction, saveOrderItemCostsAction } from '@/data/actions/order-item-costs';
import { formatPhp } from '@/lib/commerce';
import { formatReportDateTime } from '@/lib/reports/order-sales-format';
import { hasMissingOrderItemCost, parseOrderUnitCost } from '@/lib/validations/order-item-costs';
import type { OrderSalesReportRows } from '@/lib/validations/order-sales-report';

type ReportOrder = OrderSalesReportRows['rows'][number];

export function OrderItemCostsDialog({ order, onClose, onSaved }: {
  order: ReportOrder;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [confirmZero, setConfirmZero] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const inFlight = useRef(false);
  const costs = useQuery({
    queryKey: ['order-item-cost-entry', order.id],
    queryFn: async () => {
      const result = await getOrderItemCostsAction(order.id);
      if (!result.success) throw new Error('Could not load order item costs.');
      return result.data;
    },
    retry: false,
    gcTime: 0,
  });
  const missing = costs.data?.filter(hasMissingOrderItemCost) ?? [];
  const containsZero = missing.some((item) => parseOrderUnitCost(values[item.id] ?? '') === 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !missing.length) return;

    setSubmitted(true);
    const items = missing.flatMap((item) => {
      const cost = parseOrderUnitCost(values[item.id] ?? '');
      return cost === null ? [] : [{ item_id: item.id, unit_cost_minor: cost }];
    });
    if (items.length !== missing.length) {
      setError('Enter a valid unit cost for every missing item.');
      return;
    }
    if (containsZero && !confirmZero) {
      setError('Confirm the zero-cost entries before saving.');
      return;
    }

    const form = event.currentTarget;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await saveOrderItemCostsAction({ orderId: order.id, items, confirmZero });
      if (!result.success) {
        setError(result.error);
        return;
      }
      markAdminFormSaved(form);
      toast.success('Historical order costs saved.');
      void onSaved();
      onClose();
    } catch {
      setError('Could not save order costs. Try again.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal open size="wide" title="Enter historical order costs" className="print:hidden"
      onClose={() => { if (!inFlight.current) onClose(); }}>
      <form data-admin-edit onSubmit={submit} className="space-y-4" aria-busy={saving} noValidate>
        <div className="text-sm">
          <p className="font-semibold">{order.order_number}{order.invoice_no ? ` / ${order.invoice_no}` : ''}</p>
          <p>{order.customer_name}</p>
          {order.completed_at && <p className="text-muted-foreground">Completed {formatReportDateTime(order.completed_at)}</p>}
        </div>
        {costs.isPending && <p role="status">Loading order costs?</p>}
        {costs.isError && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">Could not load order item costs.</p>
            <Button type="button" variant="outline" onClick={() => void costs.refetch()}>Retry</Button>
          </div>
        )}
        {costs.data && missing.length === 0 && <p role="status">All order items already have recorded costs.</p>}
        {costs.data?.map((item) => {
          const editable = hasMissingOrderItemCost(item);
          const value = values[item.id] ?? '';
          const cost = editable ? parseOrderUnitCost(value) : item.unit_cost_minor;
          const total = item.cost_total_minor ?? (cost === null ? null : cost * item.quantity);
          return (
            <div key={item.id} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
              <div className="min-w-0 break-words text-sm">
                <p className="font-semibold">{item.product_name}</p>
                <p className="text-muted-foreground">SKU {item.sku}</p>
                <p>{item.quantity} sold at {formatPhp(item.unit_price_minor)} each</p>
              </div>
              <div className="space-y-2 text-sm">
                {editable ? (
                  <Input label="Unit cost (PHP)" inputMode="decimal" placeholder="?0.00"
                    value={value} disabled={saving} required
                    onChange={(event) => {
                      setValues({ ...values, [item.id]: event.target.value });
                      setConfirmZero(false);
                    }}
                    error={(submitted || value.trim()) && cost === null
                      ? 'Enter a non-negative amount with up to two decimals.'
                      : undefined}
                  />
                ) : <p>Recorded unit cost {cost === null ? '?' : formatPhp(cost)}</p>}
                {editable && cost !== null && cost > item.unit_price_minor && (
                  <p className="text-amber-800 dark:text-amber-300">Unit cost exceeds the selling price.</p>
                )}
                <p className="font-medium">Total cost {total === null ? '?' : formatPhp(total)}</p>
              </div>
            </div>
          );
        })}
        {containsZero && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-primary" checked={confirmZero} disabled={saving}
              onChange={(event) => setConfirmZero(event.target.checked)} />
            I confirm that the items entered as ?0.00 had no cost.
          </label>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving || costs.isFetching || !missing.length}>
            {saving ? 'Saving cost?' : 'Save cost'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
