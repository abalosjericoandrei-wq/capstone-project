"use client";

import type { ShopCatalogPage } from "@/data/commerce/catalog";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import {
  StorefrontCatalogQueryError,
  useShopCatalogPage,
} from "@/data/commerce/storefront-catalog-client";
import {
  shopCatalogFiltersSchema,
  shopPageSize,
} from "@/lib/validations/storefront-catalog-page";
import { ShopCatalogSkeleton } from "@/components/shop/ShopCatalogSkeleton";
import { ProductCard } from "@/components/shop/ProductCard";
import { useShopFilters } from "@/components/shop/ShopFiltersContext";
import { Button } from "@/components/ui/Button";
import {
  CategoryOptions,
  ShopFiltersPanel,
} from "@/components/shop/ShopFiltersPanel";

type CatalogParam =
  | "q"
  | "category"
  | "subcategory"
  | "branch"
  | "inStock"
  | "sort"
  | "page";

function updateCatalogUrl(
  changes: Partial<Record<CatalogParam, string | null>>,
  replace = false,
) {
  const url = new URL(window.location.href);
  if (!("page" in changes)) url.searchParams.delete("page");
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href === window.location.href) return;
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
}

export function ShopProductBrowser({
  branches,
  initialData,
}: {
  branches: { id: string; name: string }[];
  initialData?: ShopCatalogPage;
}) {
  const { open, popoverRoot, close } = useShopFilters();
  const [sheetOpen, setSheetOpen] = useState(false);
  function closeFilters() {
    setSheetOpen(false);
    close();
  }
  const params = useSearchParams();
  const committedSearch = params.get("q")?.trim().slice(0, 120) ?? "";
  const [draft, setDraft] = useState({
    urlSearch: committedSearch,
    value: committedSearch,
  });
  if (draft.urlSearch !== committedSearch) {
    setDraft({ urlSearch: committedSearch, value: committedSearch });
  }

  useEffect(() => {
    if (
      draft.urlSearch !== committedSearch ||
      draft.value.trim() === committedSearch
    )
      return;
    const timer = window.setTimeout(
      () => updateCatalogUrl({ q: draft.value.trim() || null }, true),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [committedSearch, draft]);

  const selectedBranch = branches.find(({ id }) => id === params.get("branch"));
  const defaultCategory =
    initialData?.facets.find(
      (facet) => facet.category_name.toLowerCase() === "e-bike",
    )?.category_id ?? null;
  const filters = shopCatalogFiltersSchema.parse({
    search: committedSearch,
    category: shopCatalogFiltersSchema.shape.category
      .catch(null)
      .parse(params.get("category") ?? defaultCategory),
    subcategory: shopCatalogFiltersSchema.shape.subcategory
      .catch(null)
      .parse(params.get("subcategory")),
    branch: selectedBranch?.id ?? null,
    inStock: params.get("inStock") === "1",
    sort: shopCatalogFiltersSchema.shape.sort
      .catch("featured")
      .parse(params.get("sort")),
    page: shopCatalogFiltersSchema.shape.page
      .catch(1)
      .parse(Number(params.get("page"))),
  });
  const defaultFilters =
    !filters.search &&
    !filters.category &&
    !filters.subcategory &&
    !filters.branch &&
    !filters.inStock &&
    filters.sort === "featured" &&
    filters.page === 1;
  const query = useShopCatalogPage(
    filters,
    defaultFilters ? initialData : undefined,
  );
  const catalogRef = useRef<HTMLDivElement>(null);

  const resultsHeadingRef = useRef<HTMLDivElement>(null);
  const facets = query.data?.facets ?? initialData?.facets ?? [];
  const categories = [
    ...new Map(
      facets.map((facet) => [facet.category_id, facet.category_name]),
    ).entries(),
  ].sort(
    ([, a], [, b]) =>
      Number(b.toLowerCase() === "e-bike") -
      Number(a.toLowerCase() === "e-bike"),
  );
  const subcategories = [
    ...new Map(
      facets
        .filter(
          (facet) =>
            !filters.category || facet.category_id === filters.category,
        )
        .map((facet) => [facet.subcategory_id, facet.subcategory_name]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const loading =
    query.isPending || (query.isPlaceholderData && !defaultFilters);
  const products = loading ? [] : (query.data?.products ?? []);
  const total = query.data?.total ?? 0;
  const pageCount = Math.ceil(total / shopPageSize);

  function applyFilter(changes: Partial<Record<CatalogParam, string | null>>) {
    catalogRef.current?.scrollIntoView({ behavior: "instant", block: "start" });
    updateCatalogUrl(changes);
    if (sheetOpen || open) return;
    resultsHeadingRef.current?.focus({ preventScroll: true });
  }

  function clearFilters() {
    setDraft({ urlSearch: committedSearch, value: "" });
    applyFilter({
      q: null,
      category: null,
      subcategory: null,
      branch: null,
      inStock: null,
      sort: null,
    });
  }

  function goToPage(page: number) {
    updateCatalogUrl({ page: page > 1 ? String(page) : null });
    resultsHeadingRef.current?.focus();
  }

  const filterPanelProps = {
    branch: filters.branch ?? "all",
    branches,
    onBranchChange: (value: string) =>
      applyFilter({ branch: value === "all" ? null : value }),
    inStockOnly: filters.inStock,
    onInStockChange: (value: boolean) =>
      applyFilter({ inStock: value ? "1" : null }),
    onClear: clearFilters,
    search: draft.value,
    onSearchChange: (value: string) =>
      setDraft({ urlSearch: committedSearch, value: value.slice(0, 120) }),
  };
  const catalogQuery = Object.fromEntries(
    [...params].filter(([key]) =>
      ["q", "category", "subcategory", "sort", "page", "inStock"].includes(key),
    ),
  );
  const selectedCategory = categories.find(([id]) => id === filters.category);

  return (
    <div ref={catalogRef} className="min-w-0 scroll-mt-28 space-y-4">
      <CategoryOptions
        tabs
        label="Categories"
        options={[...categories, [null, "All"]]}
        selected={filters.category}
        onSelect={(category) =>
          applyFilter({ category: category ?? "all", subcategory: null })
        }
      />
      <div className="grid grid-cols-1 items-start lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6">
        <ShopFiltersPanel idPrefix="shop-desktop" {...filterPanelProps} />
        <section aria-label="Products" className="min-w-0 space-y-3">
          {selectedCategory && subcategories.length > 0 && (
            <CategoryOptions
              label={selectedCategory[1] + " subcategories"}
              options={[[null, "All " + selectedCategory[1]], ...subcategories]}
              selected={filters.subcategory}
              onSelect={(subcategory) => applyFilter({ subcategory })}
            />
          )}
          <div
            ref={resultsHeadingRef}
            tabIndex={-1}
            className="flex scroll-mt-28 flex-wrap items-center justify-between gap-2 focus:outline-none"
          >
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {loading
                ? "Loading…"
                : query.data &&
                  `${total} ${total === 1 ? "product" : "products"}`}
            </p>
            <div className="ml-auto flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 lg:hidden"
                aria-haspopup="dialog"
                onClick={() => setSheetOpen(true)}
              >
                Filters
              </Button>
              <Select
                aria-label="Sort"
                className={`h-10 py-1 text-sm ${filters.sort === "featured" ? "mr-13" : "mr-0"}`}
                value={filters.sort}
                onValueChange={(value) =>
                  applyFilter({ sort: value === "featured" ? null : value })
                }
              >
                <option value="featured">Featured</option>
                <option value="price-asc">Price: Low to high</option>
                <option value="price-desc">Price: High to low</option>
              </Select>
            </div>
          </div>
          {query.isError && (
            <div
              role="alert"
              className="mb-4 space-y-2 rounded-xl border border-destructive/30 p-4"
            >
              <p>
                {query.error instanceof StorefrontCatalogQueryError
                  ? query.error.message
                  : "The catalog could not be loaded."}
              </p>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            </div>
          )}
          {loading ? (
            <ShopCatalogSkeleton showHero={false} showFilters={false} />
          ) : products.length ? (
            <div className="grid gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  compactOnNarrow
                  catalogQuery={catalogQuery}
                  stockBranchName={selectedBranch?.name}
                  stockBranchId={selectedBranch?.id}
                />
              ))}
            </div>
          ) : (
            query.data && (
              <div className="rounded-xl border bg-card px-5 py-12 text-center">
                <h3 className="font-semibold">
                  {total > 0
                    ? "No products on this page"
                    : "No matching products"}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Try a different search or change your filters.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 min-h-11"
                  onClick={total > 0 ? () => goToPage(1) : clearFilters}
                >
                  {total > 0 ? "Go to first page" : "Clear filters"}
                </Button>
              </div>
            )
          )}
        </section>
      </div>
      {!loading && pageCount > 1 && filters.page <= pageCount && (
        <nav
          aria-label="Catalog pages"
          className="mt-6 flex flex-wrap items-center justify-between gap-2 lg:ml-68"
        >
          <Button
            variant="outline"
            disabled={filters.page === 1}
            onClick={() => goToPage(filters.page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {filters.page} of {pageCount}
          </span>
          <Button
            variant="outline"
            disabled={filters.page >= pageCount}
            onClick={() => goToPage(filters.page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
      {(sheetOpen || open) &&
        popoverRoot &&
        createPortal(
          <Modal
            open
            placement="bottom"
            title="Filters"
            onClose={closeFilters}
            footer={
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="link" onClick={clearFilters}>
                  Clear filters
                </Button>
                <Button type="button" onClick={closeFilters}>
                  View products
                </Button>
              </div>
            }
          >
            <ShopFiltersPanel idPrefix="shop-mobile" {...filterPanelProps} />
          </Modal>,
          popoverRoot,
        )}
    </div>
  );
}
