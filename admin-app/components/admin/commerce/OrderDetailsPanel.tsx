"use client";

import { OrderStockWorkflow } from '@/components/admin/commerce/OrderStockWorkflow';
import { OrderUnitAssignment, useOrderUnitAssignment } from '@/components/admin/commerce/OrderUnitAssignment';
import type { OrderUnitAssignment as UnitAssignment } from '@/data/commerce/order-physical-units';
import Link from "next/link";
import { useState } from "react";
import type { StaffOrder } from "@/data/commerce/admin-orders";
import {
  cancelCommerceOrderAction,
  confirmCommerceOrderAction,
} from "@/data/actions/commerce-admin";
import { getOrderConfirmationBlocker } from "@/lib/order-queue";
import { OrderNextStep } from "@/components/admin/commerce/OrderNextStep";
import { markOrderPhoneManuallyVerifiedAction } from "@/data/actions/phone-verification";
import { OrderWarrantyHandover } from "@/components/admin/commerce/OrderWarrantyHandover";
import { CompletedOrderDocuments } from "@/components/admin/commerce/CompletedOrderDocuments";
import { OrderPhoneVerification } from "@/components/admin/commerce/OrderPhoneVerification";
import { OrderPrivateDocuments } from "@/components/admin/commerce/OrderPrivateDocuments";
import { OrderOverviewSections } from "@/components/admin/commerce/OrderOverviewSections";
import { DispatchOrderDialog } from "@/components/admin/commerce/DispatchOrderDialog";
import { OrderReleaseDialog } from "@/components/admin/commerce/OrderReleaseDialog";
import { OrderCollectionForm, ORDER_DEPOSIT_LABEL, ORDER_RELEASE_LABEL } from "@/components/admin/commerce/OrderCompletionPaymentForm";
import { markOrderFulfillmentAction } from "@/data/actions/commerce-order-completion";
import { Button } from "@/components/ui/Button";
import { CancellationReasonDialog } from "@/components/admin/CancellationReasonDialog";
import { toast } from "sonner";

type OrderAction = (
  payload: unknown,
) => Promise<{ success: boolean; error?: string }>;
export type OrderMutationAction = "confirm" | "cancel" | "release" | "transfer" | "fulfillment";
export type OrderMutationOptions = {
  reason?: string;
  unitAssignments?: UnitAssignment[];
  targetBranchId?: string;
  status?: "ready_for_pickup" | "out_for_delivery";
  riderName?: string;
  trackingRef?: string;
};

export function OrderDetailsPanel({
  order,
  storeDue,
  canManage,
  busyAction,
  isAnyOrderBusy,
  onUpdateOrder,
  onDataChanged,
}: {
  order: StaffOrder;
  storeDue: number;
  canManage: boolean;
  busyAction: OrderMutationAction | null;
  isAnyOrderBusy: boolean;
  onUpdateOrder: (
    action: OrderAction,
    mutation: OrderMutationAction,
    options?: OrderMutationOptions,
  ) => Promise<string | undefined>;
  onDataChanged: () => void;
}) {
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [verifyingPhone, setVerifyingPhone] = useState(false);
  const [phoneVerificationError, setPhoneVerificationError] = useState<
    string | null
  >(null);

  const documentsRemoved =
    order.status === "cancelled" || order.status === "expired";
  const activeReview =
    order.status === "awaiting_payment" ||
    order.status === "awaiting_confirmation";
  const collectBeforeConfirmation = canManage && activeReview && order.payment_method === "cash";
  const isPreparing = order.status === "confirmed" && order.fulfillment_status === "unfulfilled";
  const canCompleteRelease = canManage && order.status === "confirmed" && (
    order.fulfillment === "pickup" || order.fulfillment_status === "out_for_delivery"
  );
  const unitAssignment = useOrderUnitAssignment(order, canManage);
  const selectedUnits = unitAssignment.picking ? {
    complete: unitAssignment.complete,
    isError: unitAssignment.query.isError,
  } : undefined;
  const confirmationBlocker = activeReview ? getOrderConfirmationBlocker(order, selectedUnits) : null;

  const markPhoneVerified = async () => {
    setVerifyingPhone(true);
    setPhoneVerificationError(null);
    try {
      const result = await markOrderPhoneManuallyVerifiedAction({
        orderId: order.id,
      });
      if (!result.success) {
        throw new Error(
          result.error ?? "Could not verify this order contact number.",
        );
      }
      toast.success("Order contact number marked as verified.");
      onDataChanged();
    } catch (error) {
      console.error(
        "Could not manually verify an order contact number.",
        error,
      );
      const message =
        error instanceof Error
          ? error.message
          : "Could not verify this order contact number.";
      setPhoneVerificationError(message);
      toast.error(message);
    } finally {
      setVerifyingPhone(false);
    }
  };

  return (
    <div
      id={`order-details-${order.id}`}
      className="mt-4 space-y-4 border-t pt-4"
    >
      <OrderOverviewSections order={order} storeDue={storeDue} units={unitAssignment.units} />

      <div
        className={
          order.documents.length
            ? "grid grid-cols-1 gap-4 md:grid-cols-2"
            : undefined
        }
      >
        <OrderPhoneVerification order={order}
          canMarkVerified={canManage && Boolean(order.customer_id) && order.order_source === "online" &&
            order.phone_verification_status === "manual_pending" && order.status === "awaiting_confirmation"}
          busy={verifyingPhone} disabled={isAnyOrderBusy} error={phoneVerificationError}
          onVerify={() => void markPhoneVerified()} />
        {documentsRemoved ? (
          <p className="mt-3 px-4 text-sm text-muted-foreground">
            Private documents automatically removed upon{" "}
            {order.status === "expired" ? "expiration" : "cancellation"}.
          </p>
        ) : (
          <OrderPrivateDocuments
            documents={order.documents}
            canReview={canManage && activeReview}
            onReviewed={onDataChanged}
          />
        )}
      </div>

      {order.status === "completed" && (
        <CompletedOrderDocuments
          key={`${order.id}:${order.invoiceNo ?? ""}`}
          orderId={order.id}
          invoiceNo={order.invoiceNo}
          canManage={canManage}
          onDataChanged={onDataChanged}
        />
      )}

      <OrderUnitAssignment state={unitAssignment} disabled={isAnyOrderBusy} />
      {canManage && !order.completed_at && (
        <OrderStockWorkflow order={order} busyAction={busyAction} disabled={isAnyOrderBusy || verifyingPhone} onUpdateOrder={onUpdateOrder} />
      )}
      {activeReview && <OrderNextStep label={confirmationBlocker ?? "Ready to confirm"} />}
      {canManage &&
        ["awaiting_payment", "awaiting_confirmation", "confirmed"].includes(
          order.status,
        ) && (
          <footer className="mt-4 flex flex-col-reverse gap-2.5 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="w-full border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
              loading={busyAction === "cancel"}
              disabled={isAnyOrderBusy || verifyingPhone}
              onClick={() => setCancelDialogOpen(true)}
            >
              Cancel order
            </Button>
            {order.status === "awaiting_confirmation" && (
              <Button
                type="button"
                className="w-full sm:w-auto"
                loading={busyAction === "confirm"}
                disabled={isAnyOrderBusy || verifyingPhone || confirmationBlocker !== null}
                onClick={() =>
                  onUpdateOrder(confirmCommerceOrderAction, "confirm", { unitAssignments: unitAssignment.assignments })
                }
              >
                Confirm and reserve stock
              </Button>
            )}
            {collectBeforeConfirmation && (
              <Button type="button" variant="secondary" disabled={isAnyOrderBusy} onClick={() => setPaymentOpen(true)}>
                {ORDER_DEPOSIT_LABEL}
              </Button>
            )}
            {canCompleteRelease && (
              <Button type="button" variant={isPreparing ? "secondary" : "default"}
                disabled={isAnyOrderBusy} onClick={() => setReleaseOpen(true)}>
                {isPreparing ? "Release & Complete Now"
                  : order.payment_method === "home_credit" ? "Enter Home Credit & Release Unit" : ORDER_RELEASE_LABEL}
              </Button>
            )}
            {isPreparing && order.fulfillment === "pickup" && (
              <Button type="button" loading={busyAction === "fulfillment"} disabled={isAnyOrderBusy}
                onClick={() => void onUpdateOrder(markOrderFulfillmentAction, "fulfillment", { status: "ready_for_pickup" })}>
                Mark Ready for Pickup
              </Button>
            )}
            {isPreparing && order.fulfillment === "delivery" && (
              <Button type="button" disabled={isAnyOrderBusy} onClick={() => setDispatchOpen(true)}>
                Mark Out for Delivery
              </Button>
            )}
          </footer>
        )}

      {order.status === "completed" && (
        <OrderWarrantyHandover
          orderId={order.id}
          showHandover={
            canManage &&
            order.items.some((item) => item.product_type === "ebike")
          }
          receiptAction={
            <Button asChild className="w-full sm:ml-auto sm:w-auto">
              <Link href={`/admin/orders/${order.id}/receipt`} prefetch={false}>
                Print Receipt
              </Link>
            </Button>
          }
        />
      )}

      {cancelDialogOpen && (
        <CancellationReasonDialog
          title={`Cancel ${order.order_number}?`}
          description="Confirmed stock will be restored."
          onClose={() => setCancelDialogOpen(false)}
          onConfirm={(reason) =>
            onUpdateOrder(cancelCommerceOrderAction, "cancel", { reason })
          }
        />
      )}

      {canManage && isPreparing && order.fulfillment === "delivery" && dispatchOpen && (
        <DispatchOrderDialog onClose={() => setDispatchOpen(false)}
          onDispatch={(details) => onUpdateOrder(markOrderFulfillmentAction, "fulfillment", {
            status: "out_for_delivery", ...details,
          })} />
      )}
      {canCompleteRelease && releaseOpen && (
        <OrderReleaseDialog order={order} storeDue={storeDue} unitAssignment={unitAssignment}
          onClose={() => setReleaseOpen(false)}
          onComplete={() => { setReleaseOpen(false); onDataChanged(); }} />
      )}
      {collectBeforeConfirmation && paymentOpen && (
        <OrderCollectionForm orderId={order.id} balanceDueMinor={order.total_minor} collectionOnly
          pickupCard={Boolean(order.pickup_card_payment_name)}
          onCancel={() => setPaymentOpen(false)}
          onComplete={() => { setPaymentOpen(false); onDataChanged(); }} />
      )}
    </div>
  );
}
