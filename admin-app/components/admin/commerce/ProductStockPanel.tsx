"use client";

import { useCallback, type ComponentProps } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ProductStockTab } from "./ProductStockTab";
import { RealtimeStatus } from "@/components/realtime/RealtimeStatus";
import { useRealtimeChanges } from "@/components/realtime/useRealtimeChanges";
import { Button } from "@/components/ui/Button";
import { adminProductStockQueryKey, useCommerceStockQuery } from "@/data/commerce/admin-products-client";
import type { RealtimeTable } from "@/types/realtime";

const stockTables: readonly RealtimeTable[] = [
  "branches", "branch_inventory", "ebike_units", "inventory_movements",
  "branch_transfers", "branch_transfer_items", "branch_transfer_units",
];

type StockProps = Pick<ComponentProps<typeof ProductStockTab>,
  "products" | "variants" | "canManageProducts" | "isBranchScopedStaff" | "assignedBranchId"
>;

export function ProductStockPanel({ userId, ...props }: StockProps & { userId: string }) {
  const query = useCommerceStockQuery(userId, props.assignedBranchId);
  const client = useQueryClient();
  const refresh = useCallback(
    () => client.invalidateQueries({ queryKey: adminProductStockQueryKey }),
    [client],
  );
  const realtime = useRealtimeChanges(`admin-product-stock-${userId}`, stockTables, refresh);

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><RealtimeStatus state={realtime} /></div>
      {query.isError && (
        <div className="space-y-2" role="alert">
          <p className="text-sm text-destructive">{query.error.message}</p>
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>Try again</Button>
        </div>
      )}
      {query.isPending && <p role="status" className="text-sm text-muted-foreground">Loading stock...</p>}
      {query.data && <ProductStockTab {...props} {...query.data} />}
    </div>
  );
}
