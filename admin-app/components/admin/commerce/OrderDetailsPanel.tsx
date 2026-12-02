"use client";

import { OrderStockWorkflow } from '@/components/admin/commerce/OrderStockWorkflow';
import { OrderUnitAssignment, orderDocumentsApproved, useOrderUnitAssignment } from '@/components/admin/commerce/OrderUnitAssignment';
import type { OrderUnitAssignment as UnitAssignment } from '@/data/commerce/order-physical-units';
import Link from "next/link";
import { useState } from "react";
import type { StaffOrder } from "@/data/commerce/admin-orders";
import {
  cancelCommerceOrderAction,
  confirmCommerceOrderAction,
} from "@/data/actions/commerce-admin";
import { markOrderPhoneManuallyVerifiedAction } from "@/data/actions/phone-verification";
import { OrderWarrantyHandover } from "@/components/admin/commerce/OrderWarrantyHandover";
import { CompletedOrderDocuments } from "@/components/admin/commerce/CompletedOrderDocuments";
import { OrderPrivateDocuments } from "@/components/admin/commerce/OrderPrivateDocuments";
import { OrderOverviewSections } from "@/components/admin/commerce/OrderOverviewSections";
import { HomeCreditOrderCompletionForm } from "@/components/admin/commerce/HomeCreditOrderCompletionForm";
import { OrderCompletionPaymentForm } from "@/components/admin/commerce/OrderCompletionPaymentForm";
import { Button } from "@/components/ui/Button";
import { CancellationReasonDialog } from "@/components/admin/CancellationReasonDialog";
import { toast } from "sonner";

type OrderAction = (
  payload: unknown,
) => Promise<{ success: boolean; error?: string }>;
export type OrderMutationAction = "confirm" | "cancel" | "release" | "transfer";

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
    options?: { reason?: string; unitAssignments?: UnitAssignment[]; targetBranchId?: string },
  ) => Promise<string | undefined>;
  onDataChanged: () => void;
}) {
  const [completingHomeCredit, setCompletingHomeCredit] = useState(false);
  const [completingSale, setCompletingSale] = useState(false);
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
  const documentsApproved = orderDocumentsApproved(order);
  const unitAssignment = useOrderUnitAssignment(order, canManage);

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
      className="mt-5 space-y-5 border-t pt-5"
    >
      <OrderOverviewSections order={order} storeDue={storeDue} />

      <div
        className={
          order.order_source === "online" && order.documents.length
            ? "grid grid-cols-1 gap-4 md:grid-cols-2"
            : undefined
        }
      >
        {order.order_source === "online" && (
          <section className="min-w-0 space-y-3 rounded-xl border border-border/60 bg-background/60 p-4">
            <div>
              <h3 className="text-sm font-semibold">
                Phone number verification
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {order.phone_verification_status === "manual_pending"
                  ? "Pending staff verification"
                  : order.phone_verification_status === "manual_verified"
                    ? "Verified manually by staff"
                    : order.phone_verification_status === "otp_verified"
                      ? "Verified by SMS code"
                      : "Not required"}
              </p>
            </div>
            {canManage &&
              order.phone_verification_status === "manual_pending" &&
              order.status === "awaiting_confirmation" && (
                <Button
                  type="button"
                  variant="secondary"
                  className="h-auto w-full whitespace-normal text-left sm:w-auto"
                  loading={verifyingPhone}
                  disabled={isAnyOrderBusy}
                  onClick={markPhoneVerified}
                >
                  Mark phone as manually verified
                </Button>
              )}
            {phoneVerificationError && (
              <p className="text-sm text-destructive" role="alert">
                {phoneVerificationError}
              </p>
            )}
          </section>
        )}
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
      {canManage && order.status === "awaiting_confirmation" && (!documentsApproved || !unitAssignment.complete) && (
        <p className="text-sm text-muted-foreground">
          {[
            !documentsApproved && 'Approve all required documents.',
            !unitAssignment.complete && 'Assign a physical unit for every e-bike.',
          ].filter(Boolean).join(' ')}
        </p>
      )}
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
                disabled={
                  isAnyOrderBusy ||
                  !documentsApproved || !unitAssignment.complete || unitAssignment.query.isError ||
                  order.phone_verification_status === "manual_pending"
                }
                onClick={() =>
                  onUpdateOrder(confirmCommerceOrderAction, "confirm", { unitAssignments: unitAssignment.assignments })
                }
              >
                Confirm and reserve stock
              </Button>
            )}
            {order.status === "confirmed" &&
              (order.payment_method === "home_credit" ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto"
                  disabled={isAnyOrderBusy}
                  onClick={() => setCompletingHomeCredit(true)}
                >
                  Enter Home Credit details
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto"
                  disabled={isAnyOrderBusy}
                  onClick={() => setCompletingSale(true)}
                >
                  Record payment
                </Button>
              ))}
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
              <Link href={`/admin/orders/${order.id}/receipt`} prefetch={true}>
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

      {order.status === "confirmed" &&
        order.payment_method === "home_credit" &&
        completingHomeCredit && (
          <HomeCreditOrderCompletionForm
            orderId={order.id}
            totalMinor={order.total_minor}
            onCancel={() => setCompletingHomeCredit(false)}
            onComplete={() => {
              setCompletingHomeCredit(false);
              onDataChanged();
            }}
          />
        )}
      {order.status === "confirmed" &&
        order.payment_method !== "home_credit" &&
        completingSale && (
          <OrderCompletionPaymentForm
            orderId={order.id}
            balanceDueMinor={storeDue}
            pickupCard={Boolean(order.pickup_card_payment_name)}
            onCancel={() => setCompletingSale(false)}
            onComplete={() => {
              setCompletingSale(false);
              onDataChanged();
            }}
          />
        )}
    </div>
  );
}
