"use client";

import Image from "next/image";
import { ArrowLeftRight, Package } from "lucide-react";
import { getProductImageUrl } from "@/lib/commerce";
import type { KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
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
      <span
        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
          stock.available > 0
            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
            : "bg-muted text-muted-foreground"
        }`}
      >
        {stock.available > 0 ? `${stock.available} in stock` : "Out of stock"}
      </span>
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

function StockThumbnail({ path }: { path: string | null }) {
  const src = getProductImageUrl(path);
  return (
    <div className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
      {src ? (
        <Image src={src} alt="" width={40} height={40} unoptimized className="size-full object-cover" />
      ) : (
        <Package aria-hidden="true" className="size-4 text-muted-foreground" />
      )}
    </div>
  );
}

export function BranchInventoryRows({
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

  const inventoryTrigger = (row: Inventory) => ({
    tabIndex: 0,
    "aria-haspopup": "dialog" as const,
    onClick: () => onView(row),
    onKeyDown: (event: KeyboardEvent) => {
      if (
        event.target !== event.currentTarget ||
        (event.key !== "Enter" && event.key !== " ")
      )
        return;
      event.preventDefault();
      onView(row);
    },
  });

  return (
    <>
      <div className="hidden min-w-0 overflow-hidden rounded-xl border bg-card lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                {showBranch && (
                  <th scope="col" className="px-5 py-3.5">
                    Branch
                  </th>
                )}
                <th scope="col" className="px-5 py-3.5">
                  Product
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Variant / SKU
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Stock
                </th>
                {canManage && (
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row) => {
                const variant = variantById.get(row.variant_id);
                const product = variant
                  ? productById.get(variant.product_id)
                  : null;
                return (
                  <tr
                    key={`${row.branch_id}-${row.variant_id}`}
                    {...inventoryTrigger(row)}
                    className="cursor-pointer bg-card transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {showBranch && (
                      <td className="px-5 py-3.5">
                        {branchById.get(row.branch_id)?.name ?? "Inactive branch"}
                      </td>
                    )}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <StockThumbnail path={variant?.image_path ?? product?.image_path ?? null} />
                        <span>{product?.name ?? "Inactive product"}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {variant?.name ?? "Inactive variant"}
                      {variant?.sku && (
                        <span
                          title={variant.sku}
                          className="block max-w-32 truncate whitespace-nowrap font-mono text-xs text-muted-foreground xl:max-w-48"
                        >
                          {variant.sku}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <StockBadge desktop stock={stockFor(row)} />
                    </td>

                    {canManage && (
                      <td
                        className="px-5 py-3.5 text-right"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-9 rounded-md px-3 text-sm font-medium whitespace-nowrap text-primary hover:bg-accent disabled:opacity-40"
                          aria-label={`Transfer ${variant?.name ?? "inventory"} from ${branchById.get(row.branch_id)?.name ?? "branch"}`}
                          title="Transfer inventory"
                          disabled={!variant || !canTransfer(row)}
                          onClick={(event) => {
                            event.stopPropagation();
                            onTransfer(row.branch_id, row.variant_id);
                          }}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          <ArrowLeftRight
                            className="mr-2 size-4"
                            aria-hidden="true"
                          />
                          Transfer
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <ul className="space-y-3 lg:hidden">
        {rows.map((row) => {
          const variant = variantById.get(row.variant_id);
          const product = variant ? productById.get(variant.product_id) : null;
          return (
            <li
              key={`${row.branch_id}-${row.variant_id}`}
              {...inventoryTrigger(row)}
              className="cursor-pointer rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start justify-between gap-3">
                <StockThumbnail path={variant?.image_path ?? product?.image_path ?? null} />
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">
                    {product?.name ?? "Inactive product"}
                  </h3>
                  <p
                    className="truncate text-sm"
                    title={
                      variant ? `${variant.name} · ${variant.sku}` : undefined
                    }
                  >
                    {variant?.name ?? "Inactive variant"}
                    {variant?.sku && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {variant.sku}
                      </span>
                    )}
                  </p>
                  {showBranch && (
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {branchById.get(row.branch_id)?.name ?? "Inactive branch"}
                    </p>
                  )}
                </div>
                <StockBadge stock={stockFor(row)} />
              </div>
              {canManage && (
                <div
                  className="mt-2 flex flex-wrap gap-2"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 rounded-md px-3 text-sm font-medium whitespace-nowrap text-primary hover:bg-accent disabled:opacity-40"
                    aria-label={`Transfer ${variant?.name ?? "inventory"} from ${branchById.get(row.branch_id)?.name ?? "branch"}`}
                    title="Transfer inventory"
                    disabled={!variant || !canTransfer(row)}
                    onClick={(event) => {
                      event.stopPropagation();
                      onTransfer(row.branch_id, row.variant_id);
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <ArrowLeftRight
                      className="mr-2 size-4"
                      aria-hidden="true"
                    />
                    Transfer
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
