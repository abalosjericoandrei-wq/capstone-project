"use client";

import { OrderReleaseFields, readOrderHandover, type OrderReleaseDetails } from '@/components/admin/commerce/OrderReleaseFields';
import { useAdminProfile } from '@/components/providers/AdminProvider';
import { useOrderRemainingCollection } from '@/data/commerce/order-collection-client';
import { useRevealOrderAction } from '@/components/admin/commerce/useRevealOrderAction';
import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { recordOrderPaymentTransactionAction } from "@/data/actions/order-sales-report";
import { completeCommerceOrderWithPaymentAction } from "@/data/actions/commerce-order-completion";
import { formatPhp, parsePhpAmount } from "@/lib/commerce";

type PaymentMethod = "cash" | "online" | "other";

export const ORDER_DEPOSIT_LABEL = "Record Deposit / Cash Payment";
export const ORDER_RELEASE_LABEL = "Complete Release & Settle Sale";

type OrderPaymentFormProps = {
  orderId: string;
  balanceDueMinor: number;
  pickupCard?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onCancel: () => void;
  onComplete: () => void;
} & (
  | { collectionOnly: true; release?: never }
  | { collectionOnly?: false; release: OrderReleaseDetails }
);

export function OrderCompletionPaymentForm({
  orderId,
  balanceDueMinor,
  pickupCard = false,
  collectionOnly = false,
  release,
  onBusyChange,
  onCancel,
  onComplete,
}: OrderPaymentFormProps) {
  const [amount, setAmount] = useState((balanceDueMinor / 100).toFixed(2));
  const [method, setMethod] = useState<PaymentMethod>(pickupCard ? "online" : "cash");
  const [provider, setProvider] = useState(pickupCard ? "card" : "");
  const [reference, setReference] = useState("");
  const actionRef = useRevealOrderAction<HTMLFormElement>(collectionOnly);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountMinor = parsePhpAmount(amount);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const markSaved = prepareAdminFormSave(form);
    if (busy) return;
    if (amountMinor === null || amountMinor < (collectionOnly ? 1 : 0)) {
      setError(collectionOnly ? "Enter an amount greater than zero." : "Enter a valid amount received.");
      return;
    }
    if (amountMinor > balanceDueMinor) {
      setError("The amount cannot exceed the displayed balance due.");
      return;
    }

    const handover = release ? readOrderHandover(form, release.units) : null;
    if (!collectionOnly && !handover?.date) {
      setError("Choose the handover date before completing release.");
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const paymentProvider = amountMinor > 0 && method === "online" ? provider || null : null;
      const paymentReference = amountMinor > 0 && method === "online" ? reference.trim() || null : null;
      const result = collectionOnly ? await recordOrderPaymentTransactionAction({
        orderId, amountMinor, paymentMethod: method, paymentProvider,
        reference: paymentReference, transactionType: "collection", isDownpayment: false, note: null,
      }) : await completeCommerceOrderWithPaymentAction({
        orderId,
        amountMinor,
        paymentMethod: amountMinor > 0 ? method : null,
        paymentProvider,
        reference: paymentReference,
        handover,
      });
      if (!result.success) {
        setError(result.error);
        toast.error(result.error);
        return;
      }

      markSaved();
      toast.success(collectionOnly ? "Payment recorded." : "Order completed and payment recorded.");
      onComplete();
    } catch (actionError) {
      console.error(
        "Could not save the order payment.",
        actionError,
      );
      setError("Could not save the payment. Please try again.");
      toast.error("Could not save the payment. Please try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <form ref={actionRef} data-admin-edit
      className={collectionOnly ? "scroll-mt-20 space-y-4 rounded-lg border border-primary/30 bg-primary/5 p-4" : "space-y-4"}
      onSubmit={submit}
    >
      <div>
        <h3 className="font-semibold">{collectionOnly ? ORDER_DEPOSIT_LABEL : "Payment settlement"}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Balance due: {formatPhp(balanceDueMinor)}. Any unpaid remainder stays
          due.
        </p>
      </div>
      <Input
        name="amount"
        label="Amount received now (PHP)"
        type="number"
        min={collectionOnly ? "0.01" : "0"}
        max={(balanceDueMinor / 100).toFixed(2)}
        onWheel={(event) => event.currentTarget.blur()}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        required
        className="number-no-spinner max-w-[560px]"
      />
      {amountMinor !== null && amountMinor > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Method"
            value={method}
            onValueChange={(value) => {
              if (value === "cash" || value === "online" || value === "other") {
                setMethod(value);
              }
            }}
            required
          >
            <option value="cash">Cash</option>
            <option value="online">{pickupCard ? "Card / electronic payment" : "Online"}</option>
            <option value="other">Other / unspecified</option>
          </Select>
          {method === "online" && (
            <>
              <Select
                label="Provider"
                value={provider}
                onValueChange={(value) => setProvider(value)}
                required
              >
                <option value="">Select provider</option>
                <option value="gcash">GCash</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="card">Card</option>
              </Select>
              <Input
                label="Reference (optional)"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={120}
              />
            </>
          )}
        </div>
      )}
      {release && <OrderReleaseFields {...release} />}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          {collectionOnly ? ORDER_DEPOSIT_LABEL : ORDER_RELEASE_LABEL}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          data-admin-cancel onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function OrderCollectionForm(props: OrderPaymentFormProps) {
  const profile = useAdminProfile();
  const remaining = useOrderRemainingCollection(profile.id, props.orderId, true);
  if (remaining.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {remaining.error.message}
        <Button type="button" size="sm" variant="outline" onClick={() => void remaining.refetch()}>Retry</Button>
        <Button type="button" size="sm" variant="ghost" onClick={props.onCancel}>Cancel</Button>
      </div>
    );
  }
  if (remaining.isFetching || remaining.data === undefined) {
    return <p role="status" className="text-sm text-muted-foreground">Loading remaining balance...</p>;
  }
  if (props.collectionOnly && remaining.data === 0) {
    return <p role="status" className="text-sm text-muted-foreground">No balance remains to collect.</p>;
  }
  return <OrderCompletionPaymentForm {...props} balanceDueMinor={Math.min(props.balanceDueMinor, remaining.data)} />;
}
