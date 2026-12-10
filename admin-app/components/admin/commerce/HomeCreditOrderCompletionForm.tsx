'use client';

import { OrderReleaseFields, readOrderHandover, type OrderReleaseDetails } from '@/components/admin/commerce/OrderReleaseFields';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import {
  HomeCreditProcessingFields,
  type HomeCreditProcessingFormValues,
} from '@/components/admin/commerce/HomeCreditProcessingFields';
import { completeHomeCreditCommerceOrderAction } from '@/data/actions/commerce-admin';

export function HomeCreditOrderCompletionForm({
  orderId,
  totalMinor,
  release,
  onBusyChange,
  onCancel,
  onComplete,
}: {
  orderId: string;
  totalMinor: number;
  release: OrderReleaseDetails;
  onBusyChange: (busy: boolean) => void;
  onCancel: () => void;
  onComplete: () => void;
}) {
  const [values, setValues] = useState<HomeCreditProcessingFormValues>({
    accountNo: '',
    downpayment: '',
    termsMonths: '',
    monthlyPayment: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const markSaved = prepareAdminFormSave(form);
    if (busy) return;
    const handover = readOrderHandover(form, release.units);
    if (!handover.date) {
      setError('Choose the handover date before completing release.');
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setError(null);
    try {
      const result = await completeHomeCreditCommerceOrderAction({
        orderId,
        ...values,
        handover,
      });
      if (!result.success) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      markSaved();
      toast.success('Home Credit order completed.');
      onComplete();
    } catch (actionError) {
      console.error('Could not complete the Home Credit order.', actionError);
      setError('The order could not be completed. Please try again.');
      toast.error('The order could not be completed. Please try again.');
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  };

  return (
    <form data-admin-edit className="space-y-4" onSubmit={submit}>
      <div>
        <h3 className="font-semibold">Home Credit financing settlement</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Record the actual downpayment and agreed installment terms. Revenue uses the full sale total.
        </p>
      </div>
      <HomeCreditProcessingFields
        values={values}
        onChange={setValues}
        totalMinor={totalMinor}
      />
      <OrderReleaseFields {...release} />
      {error && (
        <p className="text-sm text-destructive" role="alert">{error}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Complete Home Credit &amp; Release Unit
        </Button>
        <Button type="button" variant="outline" disabled={busy} data-admin-cancel onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
