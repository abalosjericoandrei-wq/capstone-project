"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CancellationReason } from "@/components/commerce/CancellationReason";
import { customerOrderPaymentQueryKey, customerOrdersQueryKey } from "@/data/commerce/customer-query-keys";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TableMessage } from "../AdminTable";
import { Modal } from "@/components/ui/Modal";
import { OrderResults, getOrderDisplayStatus } from "./OrderResults";
import type {
  StaffOrderSummary,
} from "@/data/commerce/admin-orders";
import {
  OrderDetailsPanel,
  type OrderMutationAction,
  type OrderMutationOptions,
} from "@/components/admin/commerce/OrderDetailsPanel";
import { OrderStatusBadge } from "@/components/commerce/OrderStatusBadge";
import { Button } from "@/components/ui/Button";
import { useCommerceOrderDetailsQuery } from "@/data/commerce/admin-orders-client";
import { formatPhp } from "@/lib/commerce";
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
  orders: StaffOrderSummary[];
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<StaffOrderSummary | null>(null);
  const selectedOrder = orders.find(order => order.id === selection?.id) ?? selection;
  const drawerOpen = !!selectedOrder;
  useEffect(() => {
    if (!drawerOpen) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = previous; };
  }, [drawerOpen]);
  const details = useCommerceOrderDetailsQuery(selection?.id ?? null, canManage);

  const updateOrder = async (
    orderId: string,
    action: OrderAction,
    mutation: OrderMutationAction,
    options?: OrderMutationOptions,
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
      toast.success(mutation === 'release' ? 'Stock released. The order is back in the active queue.'
        : mutation === 'transfer' ? 'Order transferred to the destination branch.'
        : mutation === 'fulfillment' ? 'Order fulfillment updated.'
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
    <div ref={resultsRef} tabIndex={-1} aria-busy={isUpdating} className="focus:outline-none">
      {isUpdating && <p className="px-3 py-2 text-sm text-muted-foreground" role="status">Updating orders...</p>}
      {!orders.length && !isUpdating && (
        <TableMessage>
          {filters.q || filters.status || filters.startDate || filters.endDate || (!branchLocked && filters.branch)
            ? "No orders match the selected filters." : "No orders in this status."}
        </TableMessage>
      )}
      {orders.length > 0 && <OrderResults orders={orders} onView={(order, trigger) => {
        triggerRef.current = trigger;
        setError(null);
        setSelection(order);
      }} />}
      {selectedOrder && (
        <Modal open placement="right" className="wrap-anywhere [&>div]:overscroll-contain" title={selectedOrder.order_number}
          onClose={() => {
            if (pendingAction !== null) return;
            setSelection(null);
            window.requestAnimationFrame(() => {
              const trigger = triggerRef.current;
              (trigger?.isConnected && trigger.getClientRects().length ? trigger : resultsRef.current)?.focus({ preventScroll: true });
            });
          }}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{selectedOrder.customer_name}</p>
              <p className="text-muted-foreground">{selectedOrder.branch_name} &middot; {
                selectedOrder.order_number.startsWith("HIST-") ? "Historical order"
                  : selectedOrder.order_source === "walk_in" ? "Walk-in" : "Online"
              }</p>
            </div>
            <OrderStatusBadge status={getOrderDisplayStatus(selectedOrder)} compact />
            <strong className="text-base tabular-nums">{formatPhp(selectedOrder.total_minor)}</strong>
          </div>
          {(selectedOrder.delivery_rider_name || selectedOrder.delivery_tracking_ref) && (
            <p className="mt-2 break-words text-xs text-muted-foreground">
              {[selectedOrder.delivery_rider_name && "Rider " + selectedOrder.delivery_rider_name,
                selectedOrder.delivery_tracking_ref && "Tracking " + selectedOrder.delivery_tracking_ref].filter(Boolean).join(" / ")}
            </p>
          )}
          {selectedOrder.status === "cancelled" && selectedOrder.cancellation_reason && (
            <div className="mt-3"><CancellationReason reason={selectedOrder.cancellation_reason} /></div>
          )}
          {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
          {details.isPending && <p className="mt-3 text-sm text-muted-foreground" role="status">Loading order details...</p>}
          {details.isError && (
            <div className="mt-3 space-y-2" role="alert">
              <p className="text-sm text-destructive">{details.error.message}</p>
              <Button type="button" variant="outline" onClick={() => void details.refetch()}>Retry</Button>
            </div>
          )}
          {details.data && !details.isError && (
            <OrderDetailsPanel
              key={details.data.id + ":" + details.data.branch_id + ":" + details.data.status}
              order={details.data}
              storeDue={details.data.payment_method === "home_credit" ? 0 : details.data.balance_due_minor +
                (details.data.payment_method === "online" ? 0 : details.data.reservation_due_minor)}
              canManage={canManage}
              busyAction={pendingAction?.orderId === selectedOrder.id ? pendingAction.mutation : null}
              isAnyOrderBusy={pendingAction !== null}
              onUpdateOrder={(action, mutation, options) => updateOrder(selectedOrder.id, action, mutation, options)}
              onDataChanged={onDataChanged}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
