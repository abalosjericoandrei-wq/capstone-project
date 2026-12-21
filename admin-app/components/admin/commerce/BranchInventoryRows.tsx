"use client";

import { ArrowLeftRight } from "lucide-react";
import { ProductTable, ProductStatus } from "./ProductTable";
import type { Database } from "@/types/database";

type Product = Database["public"]["Tables"]["products"]["Row"];
type Variant = Database["public"]["Tables"]["product_variants"]["Row"];
type Branch = Database["public"]["Tables"]["branches"]["Row"];
type Inventory = Database["public"]["Tables"]["branch_inventory"]["Row"];

export type InventoryStock = {
  available: number;
  onHand: number;
  needsIds: number;
  isEbike: boolean;
};

function StockBadge({
  stock,
  desktop = false,
}: {
  stock: InventoryStock;
  desktop?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-1 ${desktop ? "items-start" : "items-end"}`}
    >
      <ProductStatus positive={stock.available > 0}>
        {stock.available > 0 ? `${stock.available} in stock` : "Out of stock"}
      </ProductStatus>
      {stock.isEbike && (
        <span
          className={`whitespace-nowrap text-xs ${
            stock.needsIds > 0
              ? "font-medium text-amber-800 dark:text-amber-200"
              : "text-muted-foreground"
          }`}
        >
          {stock.needsIds > 0 ? `${stock.needsIds} need IDs` : "No missing IDs"}
        </span>
      )}
    </div>
  );
}

export function BranchInventoryRows({
  pagination,
  products,
  variants,
  branches,
  activeTransferBranchIds,
  rows,
  showBranch,
  canManage,
  stockFor,
  onView,
  onTransfer,
}: {
  pagination: { page: number; total: number; onPageChange: (page: number) => void; empty: string };
  products: Product[];
  variants: Variant[];
  branches: Branch[];
  activeTransferBranchIds: string[];
  rows: Inventory[];
  showBranch: boolean;
  canManage: boolean;
  stockFor: (row: Inventory) => InventoryStock;
  onView: (row: Inventory) => void;
  onTransfer: (branchId: string, variantId: string) => void;
}) {
  const branchById = new Map(branches.map((branch) => [branch.id, branch]));
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const productById = new Map(products.map((product) => [product.id, product]));

  const canTransfer = (row: Inventory) =>
    row.stock > 0 &&
    stockFor(row).available > 0 &&
    activeTransferBranchIds.length > 1 &&
    activeTransferBranchIds.includes(row.branch_id);

  return (
    <ProductTable
      {...pagination}
      showBranch={showBranch}
      canManage={canManage}
      rows={rows.map((row) => {
        const variant = variantById.get(row.variant_id);
        const branch = branchById.get(row.branch_id)?.name;
        const stock = stockFor(row);
        return {
          id: `${row.branch_id}-${row.variant_id}`,
          product: variant && productById.get(variant.product_id),
          variant,
          branch: branch ?? "Inactive branch",
          status: <StockBadge desktop stock={stock} />,
          mobileStatus: <StockBadge stock={stock} />,
          onView: () => onView(row),
          action: {
            label: "Transfer",
            title: "Transfer inventory",
            ariaLabel: `Transfer ${variant?.name ?? "inventory"} from ${branch ?? "branch"}`,
            icon: <ArrowLeftRight className="mr-2 size-4" aria-hidden="true" />,
            disabled: !variant || !canTransfer(row),
            run: () => onTransfer(row.branch_id, row.variant_id),
          },
        };
      })}
    />
  );
}
