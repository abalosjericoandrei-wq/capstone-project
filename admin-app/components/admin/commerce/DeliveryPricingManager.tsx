'use client';

import { useId, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { getDeliveryPricingAction, saveDeliveryGatewayAction, saveDeliveryPricingAction } from '@/data/actions/delivery-pricing';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { DeliveryGateway, DeliveryPricing } from '@/types/commerce-tables';

const PinPicker = dynamic(() => import('./BranchLocationPicker'), { ssr: false });

const rateGroups = [
  { label: 'Inside Cavite', fields: [
    ['cavite_ebike_fee_minor', 'E-bike fee (PHP)'],
    ['cavite_parts_fee_minor', 'Parts & accessories fee (PHP)'],
  ] },
  { label: 'Outside Cavite', fields: [
    ['outside_ebike_base_fee_minor', 'E-bike base fee (PHP)'],
    ['outside_ebike_per_km_minor', 'E-bike rate per km (PHP)'],
    ['outside_parts_base_fee_minor', 'Parts & accessories base fee (PHP)'],
    ['outside_parts_per_km_minor', 'Parts & accessories rate per km (PHP)'],
  ] },
] as const;

export function DeliveryPricingManager() {
  const profile = useAdminProfile();
  const canManage = hasPermission(profile, PERMISSIONS.deliveryZonesManage);
  const [editor, setEditor] = useState<DeliveryGateway | 'new' | null>(null);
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
  return (
    <div className="space-y-6">
      <RatesForm pricing={pricing} canManage={canManage} onSaved={() => void query.refetch()} />
      <section className="space-y-4 rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Cavite Border Gateways</h2>
            <p className="text-sm text-muted-foreground">Confirm each pin is on a non-expressway crossing before activating it.</p>
          </div>
          {canManage && <Button type="button" onClick={() => setEditor('new')}>+ Add gateway</Button>}
        </div>
        <ul className="divide-y rounded-lg border">
          {gateways.map((gateway) => (
            <li key={gateway.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="font-medium">{gateway.name}</p>
                <p className="text-sm text-muted-foreground">
                  {gateway.latitude.toFixed(5)}, {gateway.longitude.toFixed(5)} · {gateway.is_active ? 'Active' : 'Inactive'}
                </p>
              </div>
              {canManage && <Button type="button" variant="outline" onClick={() => setEditor(gateway)}>Edit</Button>}
            </li>
          ))}
          {!gateways.length && <li className="p-3 text-sm text-muted-foreground">No border gateways have been added.</li>}
        </ul>
      </section>
      {editor && <GatewayEditor gateway={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)}
        onSaved={() => { setEditor(null); void query.refetch(); }} />}
    </div>
  );
}

function RatesForm({ pricing, canManage, onSaved }: {
  pricing: DeliveryPricing; canManage: boolean; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canManage) return;
    const markSaved = prepareAdminFormSave(event.currentTarget);
    const form = new FormData(event.currentTarget);
    const rates = Object.fromEntries(rateGroups.flatMap(({ fields }) =>
      fields.map(([key]) => [key, Math.round(Number(form.get(key)) * 100)])
    ));
    setBusy(true);
    try {
      const result = await saveDeliveryPricingAction(rates);
      if (!result.success) return toast.error(result.error);
      markSaved();
      toast.success('Delivery rates saved.');
      onSaved();
    } catch {
      toast.error('Delivery rates could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form data-admin-edit onSubmit={submit} className="space-y-4 rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">Delivery Rate Settings</h2>
      {rateGroups.map(({ label, fields }) => (
        <fieldset key={label} disabled={!canManage || busy} className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-medium">{label}</legend>
          {fields.map(([key, title]) => <Input key={key} name={key} label={title} required type="number"
            min="0" max="21474836.47" step="0.01" defaultValue={(pricing[key] / 100).toFixed(2)} />)}
        </fieldset>
      ))}
      {canManage && <Button type="submit" loading={busy}>Save delivery rates</Button>}
    </form>
  );
}

function GatewayEditor({ gateway, onClose, onSaved }: {
  gateway?: DeliveryGateway; onClose: () => void; onSaved: () => void;
}) {
  const formId = useId();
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
    <Modal open size="wide" title={gateway ? 'Edit gateway' : 'Add gateway'} onClose={() => { if (!busy) onClose(); }}
      footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" data-admin-cancel disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" form={formId} loading={busy} disabled={latitude === null || longitude === null}>Save gateway</Button>
      </div>}>
      <form id={formId} data-admin-edit onSubmit={submit} className="space-y-4">
        <fieldset className="space-y-4" disabled={busy}>
          <Input name="name" label="Gateway name" defaultValue={gateway?.name} required minLength={2} maxLength={120} />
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
