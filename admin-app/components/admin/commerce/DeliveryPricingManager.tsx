'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { AdminTable, AdminTableRow, TableAction } from '../AdminTable';
import { ProductStatus, productPageSize } from './ProductTable';
import { TablePagination } from '@/components/ui/TablePagination';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { getDeliveryPricingAction, saveDeliveryGatewayAction, saveDeliveryPricingAction } from '@/data/actions/delivery-pricing';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { DeliveryGateway, DeliveryPricing } from '@/types/commerce-tables';

const PinPicker = dynamic(() => import('./BranchLocationPicker'), { ssr: false });

const rateColumns = ['Inside Cavite flat fee', 'Outside Cavite base fee', 'Outside Cavite rate per km'];
const rateGroups = [
  { label: 'E-bike', fields: ['cavite_ebike_fee_minor', 'outside_ebike_base_fee_minor', 'outside_ebike_per_km_minor'] },
  { label: 'Parts & accessories', fields: ['cavite_parts_fee_minor', 'outside_parts_base_fee_minor', 'outside_parts_per_km_minor'] },
] as const;
const rateKeys = rateGroups.flatMap(group => [...group.fields]);
const matrix = 'md:grid md:grid-cols-[minmax(9rem,1fr)_repeat(3,minmax(0,1fr))] md:items-center md:gap-4';
const crossingInstruction = 'Confirm each pin is on a non-expressway crossing before activating it.';

export function DeliveryPricingManager() {
  const profile = useAdminProfile();
  const canManage = hasPermission(profile, PERMISSIONS.deliveryZonesManage);
  const [editor, setEditor] = useState<DeliveryGateway | 'new' | null>(null);
  const [page, setPage] = useState(1);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setEditor(null);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  const query = useQuery({
    queryKey: ['delivery-pricing-admin', profile.id],
    queryFn: async () => {
      const result = await getDeliveryPricingAction();
      if (!result.success) throw new Error(result.error);
      return result;
    },
    retry: false,
  });
  if (query.isPending) return <p role="status">Loading delivery settings…</p>;
  if (query.isError) return (
    <div className="space-y-2"><p role="alert">{query.error.message}</p>
      <Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
    </div>
  );
  const { pricing, gateways } = query.data;
  const current = Math.min(page, Math.max(1, Math.ceil(gateways.length / productPageSize)));
  const start = (current - 1) * productPageSize;
  return (
    <div className="space-y-5">
      <RatesForm pricing={pricing} canManage={canManage} onSaved={async () => (await query.refetch()).isSuccess} />
      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Cavite border gateways</h2>
            <p className="text-sm text-muted-foreground">{crossingInstruction}</p>
          </div>
          {canManage && <Button type="button" aria-haspopup="dialog" onClick={event => { trigger.current = event.currentTarget; setEditor('new'); }}>Add gateway</Button>}
        </div>
        <AdminTable label="Cavite border gateways"
          columns={['Gateway name', 'Latitude', 'Longitude', 'Status', ...(canManage ? ['Actions'] : [])]}
          empty={!gateways.length ? 'No border gateways have been added.' : undefined}>
          {gateways.slice(start, start + productPageSize).map(gateway => (
            <AdminTableRow key={gateway.id}>
              <th scope="row" className="col-span-full text-left font-medium">{gateway.name}</th>
              <td className="tabular-nums">
                <span className="block text-xs text-muted-foreground lg:hidden">Latitude</span>
                {gateway.latitude.toFixed(5)}
              </td>
              <td className="tabular-nums">
                <span className="block text-xs text-muted-foreground lg:hidden">Longitude</span>
                {gateway.longitude.toFixed(5)}
              </td>
              <td><ProductStatus positive={gateway.is_active}>{gateway.is_active ? 'Active' : 'Inactive'}</ProductStatus></td>
              {canManage && <td className="text-right">
                <TableAction aria-haspopup="dialog" aria-label={`Edit ${gateway.name}`}
                  onClick={event => { trigger.current = event.currentTarget; setEditor(gateway); }}>Edit</TableAction>
              </td>}
            </AdminTableRow>
          ))}
        </AdminTable>
        {gateways.length > productPageSize && <TablePagination page={current} pageSize={productPageSize}
          total={gateways.length} onPageChange={setPage} />}
      </section>
      {canManage && editor && <GatewayEditor gateway={editor === 'new' ? undefined : editor} onClose={close}
        onSaved={() => { close(); void query.refetch(); }} />}
    </div>
  );
}

function RatesForm({ pricing, canManage, onSaved }: {
  pricing: DeliveryPricing; canManage: boolean; onSaved: () => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<typeof rateKeys[number], string>>>({});
  const changed = rateKeys.some(key => {
    const raw = draft[key];
    return raw !== undefined && (raw === '' || Math.round(Number(raw) * 100) !== pricing[key]);
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canManage || !changed) return;
    const markSaved = prepareAdminFormSave(event.currentTarget);
    const form = new FormData(event.currentTarget);
    const rates = Object.fromEntries(rateKeys.map(key => [key, Math.round(Number(form.get(key)) * 100)]));
    setBusy(true);
    try {
      const result = await saveDeliveryPricingAction(rates);
      if (!result.success) return toast.error(result.error);
      markSaved();
      toast.success('Delivery rates saved.');
      if (await onSaved()) setDraft({});
    } catch {
      toast.error('Delivery rates could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form data-admin-edit onSubmit={submit} className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Delivery rate settings</h2>
      <div className={`hidden text-sm font-medium text-muted-foreground ${matrix}`} aria-hidden="true">
        <span>Product type</span>
        {rateColumns.map(title => <span key={title}>{title}</span>)}
      </div>
      <div className="divide-y md:divide-none md:space-y-3">
        {rateGroups.map(({ label, fields }) => (
          <div key={label} className={`space-y-3 py-3 first:pt-0 last:pb-0 md:space-y-0 md:py-0 ${matrix}`}>
            <p className="text-sm font-medium">{label}</p>
            {fields.map((key, index) => (
              <Input key={key} name={key} required type="number" leadingIcon="₱"
                label={<span className="md:sr-only">{rateColumns[index]}</span>}
                aria-label={`${label} — ${rateColumns[index]}`}
                containerClassName="md:space-y-0 md:[&>label]:hidden"
                disabled={!canManage || busy} min="0" max="21474836.47" step="0.01"
                value={draft[key] ?? (pricing[key] / 100).toFixed(2)}
                onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
            ))}
          </div>
        ))}
      </div>
      {canManage && <footer className="flex justify-end border-t pt-3">
        <Button type="submit" disabled={!changed} loading={busy}>Save delivery rates</Button>
      </footer>}
    </form>
  );
}

function GatewayEditor({ gateway, onClose, onSaved }: {
  gateway?: DeliveryGateway; onClose: () => void; onSaved: () => void;
}) {
  const formId = useId();
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, []);
  const [latitude, setLatitude] = useState<number | null>(gateway?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(gateway?.longitude ?? null);
  const [previewAddress, setPreviewAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || latitude === null || longitude === null) return;
    const markSaved = prepareAdminFormSave(event.currentTarget);
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await saveDeliveryGatewayAction({ id: gateway?.id, name: form.get('name'),
        latitude, longitude, is_active: form.get('active') === 'on' });
      if (!result.success) return setError(result.error ?? 'The gateway could not be saved.');
      markSaved();
      toast.success('Border gateway saved.');
      onSaved();
    } catch {
      setError('The gateway could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open placement="right" title={gateway ? 'Edit gateway' : 'Add gateway'} onClose={() => { if (!busy) onClose(); }}
      footer={<div className="flex flex-wrap justify-end gap-2 pb-3">
        <Button type="button" variant="outline" data-admin-cancel disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" form={formId} loading={busy} disabled={latitude === null || longitude === null}>Save gateway</Button>
      </div>}>
      <form id={formId} data-admin-edit onSubmit={submit} className="space-y-4">
        <fieldset className="min-w-0 space-y-3" disabled={busy}>
          <Input name="name" label="Gateway name" defaultValue={gateway?.name} required minLength={2} maxLength={120} />
          <p className="text-sm text-muted-foreground">{crossingInstruction}</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={gateway?.is_active ?? false} /> Active at checkout
          </label>
          <PinPicker latitude={latitude} longitude={longitude} address={previewAddress} onAddressChange={setPreviewAddress}
            onAddressResolvingChange={() => {}} onChange={(lat, lng) => { setLatitude(lat); setLongitude(lng); }} />
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </Modal>
  );
}
