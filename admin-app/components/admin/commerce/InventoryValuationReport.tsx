"use client";

import { useState } from "react";
import { AlertCircle, Boxes, CircleDollarSign } from "lucide-react";
import { CatalogThumbnail } from "@/components/admin/commerce/CatalogThumbnail";
import { useInventoryValuationQuery } from "@/data/commerce/inventory-valuation-client";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import type { InventoryValuationResponse } from "@/lib/validations/inventory-valuation";
import type { UserProfile } from "@/types/database";

function formatMinor(value: string) {
  const minor = BigInt(value);
  const hundred = BigInt(100);
  const amount = (minor / hundred).toLocaleString("en-PH");
  const cents = String(minor % hundred).padStart(2, "0");
  return `₱${amount}.${cents}`;
}

function hasDistinctVariantName(productName: string, variantName: string) {
  const variant = variantName.trim();
  return variant.length > 0 && variant.toLowerCase() !== productName.trim().toLowerCase();
}

function InventoryTable({
  rows,
}: {
  rows: InventoryValuationResponse["result"]["rows"];
}) {
  return (
    <>
      <div className="space-y-3 xl:@min-[60rem]:hidden">
        {rows.map((row) => {
          const showVariant = hasDistinctVariantName(row.product_name, row.variant_name);
          return (
            <article
              key={`${row.branch_id}:${row.variant_id}`}
              className="min-w-0 space-y-3 rounded-xl border bg-card p-3 @min-[40rem]:p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <CatalogThumbnail src={row.image_url ?? null} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground wrap-anywhere">
                    {row.branch_name} &middot;{" "}
                    <span className="font-mono">{row.sku}</span>
                  </p>
                  <h3 className="mt-0.5 font-semibold leading-snug wrap-break-word">
                    {row.product_name}
                  </h3>
                  {showVariant && (
                    <p className="text-sm text-muted-foreground wrap-break-word">
                      {row.variant_name}
                    </p>
                  )}
                </div>
              </div>
              <dl className="grid gap-x-4 gap-y-2.5 border-t pt-3 text-sm @min-[20rem]:grid-cols-2 @min-[34rem]:grid-cols-3 [&_dt]:text-xs [&_dt]:text-muted-foreground">
                <div>
                  <dt>On hand</dt>
                  <dd className="font-semibold tabular-nums">
                    {row.quantity_on_hand.toLocaleString("en-PH")}
                  </dd>
                </div>
                <div>
                  <dt>Known value</dt>
                  <dd className="whitespace-nowrap font-semibold tabular-nums">
                    {formatMinor(row.known_value_minor)}
                  </dd>
                </div>
                <div>
                  <dt>Known-cost units</dt>
                  <dd className="font-semibold tabular-nums">
                    {row.known_cost_quantity.toLocaleString("en-PH")}
                  </dd>
                </div>
              </dl>
              {row.unknown_cost_quantity > 0 && (
                <p className="text-xs text-muted-foreground">
                  {row.unknown_cost_quantity.toLocaleString("en-PH")}{" "}
                  {row.unknown_cost_quantity === 1 ? "unit" : "units"} without
                  historical receipt cost
                </p>
              )}
            </article>
          );
        })}
      </div>
      <div
        role="region"
        aria-label="Inventory valuation table"
        tabIndex={0}
        className="hidden min-w-0 overflow-x-auto rounded-xl border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring xl:@min-[60rem]:block"
      >
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3">Branch</th>
              <th scope="col" className="px-4 py-3">Product / variant</th>
              <th scope="col" className="px-4 py-3">SKU</th>
              <th scope="col" className="px-4 py-3 text-right">On hand</th>
              <th scope="col" className="px-4 py-3 text-right">Known cost</th>
              <th scope="col" className="px-4 py-3 text-right">Known value</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => {
              const showVariant = hasDistinctVariantName(row.product_name, row.variant_name);
              return (
                <tr key={`${row.branch_id}:${row.variant_id}`} className="bg-card">
                  <td className="px-4 py-3">{row.branch_name}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <CatalogThumbnail src={row.image_url ?? null} size={40} />
                      <div className="min-w-0">
                        <p className="font-medium leading-snug">{row.product_name}</p>
                        {showVariant && (
                          <p className="text-xs text-muted-foreground">{row.variant_name}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                    {row.sku}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    {row.quantity_on_hand.toLocaleString("en-PH")}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    <span>{row.known_cost_quantity.toLocaleString("en-PH")}</span>
                    {row.unknown_cost_quantity > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {row.unknown_cost_quantity.toLocaleString("en-PH")} unknown cost
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">
                    {formatMinor(row.known_value_minor)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function InventorySkeleton() {
  return (
    <>
      <div
        className="grid gap-3 @min-[24rem]:grid-cols-2"
        aria-label="Loading inventory valuation"
      >
        {[0, 1].map((index) => (
          <div key={index} className="h-24 animate-pulse rounded-xl border bg-card p-4 @min-[40rem]:p-5">
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <div className="mt-3 h-7 w-24 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="space-y-3 xl:@min-[60rem]:hidden" aria-hidden="true">
        {[0, 1].map((index) => (
          <div key={index} className="h-36 animate-pulse rounded-xl border bg-card p-4" />
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-xl border bg-card xl:@min-[60rem]:block" aria-hidden="true">
        <div className="h-10 border-b bg-muted/50" />
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center justify-between gap-4 border-b p-4 last:border-b-0">
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-4 w-40 animate-pulse rounded bg-muted" />
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </>
  );
}

type InventoryValuationProfile = Pick<
  UserProfile,
  "id" | "role_id" | "scope" | "is_full_access" | "branch_id" | "permissions"
>;

export function InventoryValuationReport({
  profile,
}: {
  profile: InventoryValuationProfile;
}) {
  const [branchId, setBranchId] = useState("all");
  const [page, setPage] = useState(1);
  const query = useInventoryValuationQuery(
    profile,
    branchId === "all" ? null : branchId,
    page,
    50,
  );
  const { data } = query;
  const branches = data?.branches ?? [];
  const pageCount = data
    ? Math.max(1, Math.ceil(data.result.total / data.page_size))
    : 1;
  const error =
    query.error instanceof Error
      ? query.error.message
      : query.isError
        ? "Inventory valuation could not be loaded."
        : null;
  const unknownCostTotal = data?.result.summary.unknown_cost_quantity ?? 0;

  return (
    <section className="@container min-w-0 space-y-4" aria-busy={query.isFetching}>
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 @min-[40rem]:flex-row @min-[40rem]:items-end @min-[40rem]:justify-between @min-[40rem]:p-4">
        <Select
          label="Branch"
          className="min-h-11"
          containerClassName="w-full min-w-0 [&_label]:mb-1.5 @min-[40rem]:order-2 @min-[40rem]:w-64 @min-[40rem]:shrink-0"
          value={branchId}
          onValueChange={(value) => {
            setPage(1);
            setBranchId(value);
          }}
        >
          <option value="all">All accessible branches</option>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
        <div className="min-w-0 rounded-lg bg-muted/50 px-3 py-2.5 text-sm leading-relaxed text-muted-foreground @min-[40rem]:order-1 @min-[40rem]:max-w-2xl @min-[40rem]:bg-transparent @min-[40rem]:p-0">
          <p>
            Known value includes only costed stock currently on hand. Legacy or
            adjusted stock with no receipt cost is counted separately.
          </p>
          {unknownCostTotal > 0 && (
            <p className="mt-1 text-xs font-medium text-foreground">
              {unknownCostTotal.toLocaleString("en-PH")}{" "}
              {unknownCostTotal === 1 ? "unit" : "units"} on hand currently{" "}
              {unknownCostTotal === 1 ? "has" : "have"} no historical receipt
              cost and {unknownCostTotal === 1 ? "is" : "are"} excluded from
              known value.
            </p>
          )}
        </div>
      </div>

      {error && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
          role="alert"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {data && query.isFetching && (
        <p className="text-sm text-muted-foreground" role="status">
          Updating inventory valuation…
        </p>
      )}

      {!data && query.isPending ? (
        <InventorySkeleton />
      ) : data ? (
        <>
          <div className="grid gap-3 @min-[24rem]:grid-cols-2">
            <article className="flex h-full min-w-0 flex-col justify-between rounded-xl border bg-card p-4 @min-[40rem]:p-5">
              <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground @min-[40rem]:text-sm">
                <CircleDollarSign className="size-4 shrink-0" aria-hidden="true" />
                Known inventory value
              </p>
              <p className="mt-2 whitespace-nowrap text-xl font-semibold tabular-nums @min-[40rem]:mt-3 @min-[40rem]:text-2xl">
                {formatMinor(data.result.summary.known_value_minor)}
              </p>
            </article>
            <article className="flex h-full min-w-0 flex-col justify-between rounded-xl border bg-card p-4 @min-[40rem]:p-5">
              <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground @min-[40rem]:text-sm">
                <Boxes className="size-4 shrink-0" aria-hidden="true" />
                Tracked variants
              </p>
              <p className="mt-2 whitespace-nowrap text-xl font-semibold tabular-nums @min-[40rem]:mt-3 @min-[40rem]:text-2xl">
                {data.result.total.toLocaleString("en-PH")}
              </p>
            </article>
          </div>
          {data.result.rows.length === 0 ? (
            <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
              No stock is currently on hand for this branch.
            </p>
          ) : (
            <>
              <InventoryTable rows={data.result.rows} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  Page {data.page} of {pageCount} &middot;{" "}
                  {data.result.total.toLocaleString("en-PH")} variants
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page <= 1 || query.isFetching}
                    onClick={() => setPage((current) => current - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page >= pageCount || query.isFetching}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </>
      ) : null}
    </section>
  );
}
