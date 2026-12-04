"use client";

import type { OrderUnitAssignment } from '@/data/commerce/order-physical-units';
import { useQueryClient } from "@tanstack/react-query";
import { CancellationReason } from "@/components/commerce/CancellationReason";
import { customerOrderPaymentQueryKey, customerOrdersQueryKey } from "@/data/commerce/customer-query-keys";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ClipboardList, Clock, Upload } from "lucide-react";
import type {
  StaffOrder,
} from "@/data/commerce/admin-orders";
import {
  OrderDetailsPanel,
  type OrderMutationAction,
} from "@/components/admin/commerce/OrderDetailsPanel";
import { useRevealOrderAction } from '@/components/admin/commerce/useRevealOrderAction';
import { OrderStatusBadge } from "@/components/commerce/OrderStatusBadge";
import { Button } from "@/components/ui/Button";
import { getOrderNextStep, getOrderTab, ORDER_TABS } from "@/lib/order-queue";
import { buildOrdersHref, formatPhp } from "@/lib/commerce";
import type { OrderFilters } from "@/lib/validations/order-filters";

type OrderAction = (
  payload: unknown,
) => Promise<{ success: boolean; error?: string }>;

export function OrderManager({
  orders,
  filters,
  canManage,
  branchLocked,
  isUpdating,
  onDataChanged,
}: {
  orders: StaffOrder[];
  filters: OrderFilters;
  canManage: boolean;
  branchLocked: boolean;
  isUpdating: boolean;
  onDataChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [pendingAction, setPendingAction] = useState<{
    orderId: string;
    mutation: OrderMutationAction;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const expandedCardRef = useRevealOrderAction<HTMLElement>(expandedOrderId, 'container');

  const updateOrder = async (
    orderId: string,
    action: OrderAction,
    mutation: OrderMutationAction,
    options?: { reason?: string; unitAssignments?: OrderUnitAssignment[]; targetBranchId?: string },
  ) => {
    setPendingAction({ orderId, mutation });
    setError(null);
    try {
      const result = await action({ orderId, ...options });
      if (!result.success) {
        const message = result.error ?? "Could not update this order.";
        setError(message);
        toast.error(message);
        if (mutation === 'confirm') onDataChanged();
        return message;
      }
      if (mutation === "start" && filters.view !== "history") {
        window.history.replaceState(null, "", buildOrdersHref({
          view: "in_progress", search: filters.q, branchId: filters.branch,
          startDate: filters.startDate, endDate: filters.endDate,
        }));
      }
      toast.success(mutation === "start" ? "Order processing started." : mutation === 'release' ? 'Stock released. The order is back in the active queue.'
        : mutation === 'transfer' ? 'Order transferred to the destination branch.'
        : 'Order status updated.');
      onDataChanged();
      if (mutation === "cancel" || mutation === "release" || mutation === "transfer") {
        void queryClient.invalidateQueries({ queryKey: customerOrdersQueryKey });
        void queryClient.invalidateQueries({ queryKey: customerOrderPaymentQueryKey });
      }
    } catch (actionError) {
      console.error("Could not update order status.", actionError);
      const message = "Could not update this order. Please try again.";
      setError(message);
      toast.error(message);
      return message;
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-4" aria-busy={isUpdating}>
        {isUpdating && (
          <p className="text-sm text-muted-foreground" role="status">
            Updating orders…
          </p>
        )}
        {error && (
          <p
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            role="alert"
          >
            {error}
          </p>
        )}
        {!orders.length && !isUpdating && (
          <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
            {filters.q || filters.status || (!branchLocked && filters.branch)
              ? "No orders match the selected filters."
              : "No orders in this status."}
          </p>
        )}
        {orders.map((order) => {
          const storeDue =
            order.payment_method === "home_credit"
              ? 0
              : order.balance_due_minor +
                (order.payment_method === "online"
                  ? 0
                  : order.reservation_due_minor);
          const nextStep = getOrderNextStep(order);
          const tab = getOrderTab(order);
          const statusLabel = ORDER_TABS.find(({ id }) => id === tab)?.label;
          const reuploaded = nextStep?.startsWith("Re-uploaded ");
          const waiting = nextStep?.startsWith("Waiting ");
          const NextStepIcon = reuploaded ? Upload : waiting ? Clock : ClipboardList;
          const nextStepColor = reuploaded ? "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100"
            : waiting ? "bg-muted text-muted-foreground"
              : "bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-100";
          const isExpanded = expandedOrderId === order.id;
          const detailsId = `order-details-${order.id}`;
          return (
            <article
              key={order.id}
              ref={isExpanded ? expandedCardRef : undefined}
              tabIndex={isExpanded ? -1 : undefined}
              aria-labelledby={`order-heading-${order.id}`}
              className="scroll-mt-[calc(4rem+1.5rem)] rounded-xl border bg-card p-4 focus:outline-none sm:p-5"
            >
              <header className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h2 id={`order-heading-${order.id}`} className="text-lg font-semibold">{order.order_number}</h2>
                    <p className="break-words text-sm">{order.customer_name}</p>
                  </div>
                  <p className="mt-1 break-words text-sm text-muted-foreground">
                    {order.order_source === "walk_in" ? "Walk-in" : "Online"} &middot; {order.fulfillment === "pickup" ? "Pickup" : "Delivery"}
                    {order.branch_name ? " / " + order.branch_name : ""}
                  </p>
                  <p className="mt-1 text-sm font-semibold">{formatPhp(order.total_minor)}</p>
                </div>
                <div className="min-w-0 space-y-1 sm:text-right">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                    <OrderStatusBadge status={tab === "in_progress" ? "confirmed" : order.status} label={statusLabel} />
                  </div>
                  <Button
                    variant="link"
                    size="sm"
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={isExpanded ? detailsId : undefined}
                    onClick={() =>
                      setExpandedOrderId(isExpanded ? null : order.id)
                    }
                    className="min-h-11 w-full justify-between px-0 text-sm font-medium sm:w-auto sm:gap-2"
                  >
                    {isExpanded ? "Hide details" : "View details"}
                    <ChevronDown
                      aria-hidden="true"
                      className={`size-4 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                    />
                  </Button>
                </div>
              </header>
                  {nextStep && (
                    <p className={"mt-2 inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-sm font-semibold " + nextStepColor}>
                      <NextStepIcon className="size-4 shrink-0" aria-hidden="true" />
                      {nextStep}
                    </p>
                  )}

              {order.status === "cancelled" && order.cancellation_reason && (
                <div className="mt-3"><CancellationReason reason={order.cancellation_reason} /></div>
              )}
              {isExpanded && (
                <OrderDetailsPanel
                  key={order.id + ":" + order.branch_id + ":" + order.status}
                  order={order}
                  storeDue={storeDue}
                  canManage={canManage}
                  busyAction={
                    pendingAction?.orderId === order.id
                      ? pendingAction.mutation
                      : null
                  }
                  isAnyOrderBusy={pendingAction !== null}
                  onUpdateOrder={(action, mutation, options) => updateOrder(order.id, action, mutation, options)}
                  onDataChanged={onDataChanged}
                />
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
