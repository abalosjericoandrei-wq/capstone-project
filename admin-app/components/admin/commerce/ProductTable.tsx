import Image from "next/image";
import { Package } from "lucide-react";
import { getProductImageUrl } from "@/lib/commerce";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { Database } from "@/types/database";

import { AdminTable, AdminTableRow, TableAction } from "../AdminTable";
import { TablePagination } from "@/components/ui/TablePagination";

export const productPageSize = 10;

type Product = Database["public"]["Tables"]["products"]["Row"];
type Variant = Database["public"]["Tables"]["product_variants"]["Row"];

export function StockThumbnail({ path }: { path: string | null }) {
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

type Row = {
  id: string;
  product?: Product | null;
  variant?: Variant;
  branch?: string;
  price?: string;
  status: ReactNode;
  mobileStatus?: ReactNode;
  onView?: (trigger: HTMLElement) => void;
  action?: {
    label: string;
    icon: ReactNode;
    title?: string;
    ariaLabel?: string;
    disabled?: boolean;
    run: (trigger: HTMLButtonElement) => void;
  };
};

function rowTrigger({ onView }: Row) {
  if (!onView) return {};
  return {
    tabIndex: 0,
    "aria-haspopup": "dialog" as const,
    onClick: (event: MouseEvent<HTMLElement>) => onView(event.currentTarget),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      onView(event.currentTarget);
    },
  };
}

function actionButton({ action }: Row) {
  return action && (
    <TableAction
      aria-label={action.ariaLabel} title={action.title} disabled={action.disabled}
      onClick={(event) => { event.stopPropagation(); action.run(event.currentTarget); }}
      onKeyDown={(event) => event.stopPropagation()}>
      {action.icon}
      {action.label}
    </TableAction>
  );
}

export function ProductStatus({ positive, destructive, children }: { positive: boolean; destructive?: boolean; children: ReactNode }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${destructive ? "bg-destructive/10 text-destructive" : positive
      ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
      : "bg-muted text-muted-foreground"}`}>
      {children}
    </span>
  );
}

export function ProductTable({ rows, showBranch, showPrice, canManage, empty, page, total, onPageChange }: {
  rows: Row[];
  showBranch?: boolean;
  showPrice?: boolean;
  canManage: boolean;
  empty: string;
  page: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <>
      <AdminTable label={showPrice ? "Product variants" : "Branch inventory"}
        columns={[
          ...(showBranch ? ["Branch"] : []), "Product", "Variant / SKU",
          ...(showPrice ? ["Selling price", "Status"] : ["Stock"]),
          ...(canManage ? ["Actions"] : []),
        ]}
        empty={!total ? empty : undefined}
        mobile={
          <ul className="space-y-3 lg:hidden">
            {rows.map((row) => {
              const { product, variant } = row;
              return (
                <li
                  key={row.id}
                  {...rowTrigger(row)}
                  className={`${row.onView ? "cursor-pointer" : ""} rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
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
                      {showPrice && <p className="mt-1 text-sm tabular-nums">{row.price}</p>}
                      {showBranch && (
                        <p className="mt-1 break-words text-xs text-muted-foreground">
                          {row.branch}
                        </p>
                      )}
                    </div>
                    {row.mobileStatus ?? row.status}
                  </div>
                  {canManage && (
                    <div
                      className="mt-2 flex flex-wrap gap-2"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {actionButton(row)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        }>
        {rows.map((row) => {
          const { product, variant } = row;
          return (
            <AdminTableRow key={row.id} {...rowTrigger(row)}>
              {showBranch && (
                <td>
                  {row.branch}
                </td>
              )}
              <td>
                <div className="flex items-center gap-3">
                  <StockThumbnail path={variant?.image_path ?? product?.image_path ?? null} />
                  <span>{product?.name ?? "Inactive product"}</span>
                </div>
              </td>
              <td>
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
              {showPrice && <td className="tabular-nums">{row.price}</td>}
              <td>
                {row.status}
              </td>

              {canManage && (
                <td
                  className="text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  {actionButton(row)}
                </td>
              )}
            </AdminTableRow>
          );
        })}
      </AdminTable>
      {total > 0 && <TablePagination page={page} pageSize={productPageSize} total={total} onPageChange={onPageChange} />}
    </>
  );
}
