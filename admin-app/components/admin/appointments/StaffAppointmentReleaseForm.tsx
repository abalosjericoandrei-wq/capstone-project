'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { updateStaffServiceAppointmentAction } from '@/data/actions/service-appointments';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import type { StaffServiceAppointment } from '@/data/appointments/queries';
import { staffServiceAppointmentUpdateSchema } from '@/lib/validations/service-appointments';
import { useStaffWarrantyDetails } from './StaffWarrantyPanel';

export function StaffAppointmentReleaseForm({ appointment, userId }: { appointment: StaffServiceAppointment; userId: string }) {
  const isHomeService = appointment.service_mode === 'home_service';
  const warranty = useStaffWarrantyDetails(appointment.id, userId, Boolean(appointment.warranty_assessment));
  const defaultOutcome = warranty.data?.decision === 'covered_repair' ? 'warranty_covered' : 'paid';
  const [selectedOutcome, setOutcome] = useState<string | null>(null);
  const outcome = selectedOutcome ?? defaultOutcome;
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const invalidate = useInvalidateServiceAppointmentsQuery();
  const total = appointment.final_total_minor ?? appointment.estimate_minor;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const markSaved = prepareAdminFormSave(event.currentTarget);
    const parsed = staffServiceAppointmentUpdateSchema.safeParse({
      id: appointment.id, status: 'completed', scheduledAt: appointment.scheduled_at,
      assignedTechnicianId: appointment.assigned_technician_id, estimateMinor: appointment.estimate_minor,
      finalTotalMinor: outcome === 'paid' ? Math.round(Number(data.get('total')) * 100) : 0,
      settlement: {
        outcome,
        method: outcome === 'paid' ? data.get('method') || null : null,
        reference: outcome === 'paid' ? String(data.get('reference') ?? '').trim() || null : null,
      },
    });
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    setSaving(true);
    setError('');
    try {
      const result = await updateStaffServiceAppointmentAction(parsed.data);
      if (!result.success) { setError(result.error); return; }
      markSaved();
      await invalidate();
      toast.success(isHomeService ? 'On-site handover confirmed.' : 'Unit released.');
    } catch {
      setError('Could not confirm release. Refresh the appointment before trying again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form data-admin-edit onSubmit={submit} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
      <h3 className="font-semibold sm:col-span-2">{isHomeService ? 'Settlement & on-site handover' : 'Settlement & release'}</h3>
      <Select label="Settlement Outcome" value={outcome} onValueChange={setOutcome}>
        <option value="paid">Paid</option>
        <option value="warranty_covered">Covered by Warranty</option>
        <option value="no_charge">No Charge</option>
      </Select>
      {outcome === 'paid' ? (
        <>
          <Input name="total" label="Final Total (PHP)" required type="number" min="0.01" step="0.01"
            defaultValue={total === null ? '' : (total / 100).toFixed(2)} />
          <Select name="method" label="Payment Method" required defaultValue="">
            <option value="">Choose a payment method</option>
            <option value="cash">Cash</option><option value="online">Online</option>
            <option value="home_credit">Home Credit</option><option value="other">Other</option>
          </Select>
          <Input name="reference" label="Reference / OR #" maxLength={120} />
        </>
      ) : <Input label="Final Total (PHP)" readOnly value="0.00" />}
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2 sm:text-right">
        <Button type="submit" loading={saving} disabled={Boolean(appointment.warranty_assessment && warranty.isPending)}>{isHomeService ? 'Record Settlement & Confirm Handover' : 'Record Payment & Release Unit'}</Button>
      </div>
    </form>
  );
}
