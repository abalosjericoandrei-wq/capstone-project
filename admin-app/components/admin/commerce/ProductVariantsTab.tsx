"use client";

import { ProductTable, ProductStatus, productPageSize as pageSize } from "./ProductTable";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Search } from "lucide-react";
import { CatalogThumbnail } from "@/components/admin/commerce/CatalogThumbnail";
import { VariantEditor } from "@/components/admin/commerce/VariantEditor";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import type { AdminCatalogProduct, AdminCatalogVariant } from "@/data/commerce/admin-queries";
import { formatPhp } from "@/lib/commerce";
import type { Database } from "@/types/database";

type Category = Database["public"]["Tables"]["product_categories"]["Row"];

export function ProductVariantsTab({
  products,
  variants,
  categories,
  canManageProducts,
}: {
  products: AdminCatalogProduct[];
  variants: AdminCatalogVariant[];
  categories: Category[];
  canManageProducts: boolean;
}) {
  const [selected, setSelected] = useState<{
    product?: AdminCatalogProduct;
    variant?: AdminCatalogVariant;
  } | null>(null);
  const trigger = useRef<HTMLElement>(null);
  const [page, setPage] = useState(1);
  const open = selected !== null && canManageProducts;
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = previous; };
  }, [open]);

  function closeModal() {
    setSelected(null);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const normalizedSearch = search.trim().toLowerCase();
  const byProduct = new Map<string, AdminCatalogVariant[]>();
  for (const variant of variants) {
    const group = byProduct.get(variant.product_id);
    if (group) group.push(variant);
    else byProduct.set(variant.product_id, [variant]);
  }
  const filteredProducts = products.flatMap((product) => {
    if (categoryFilter !== "all" && product.category_id !== categoryFilter)
      return [];
    const categoryName = categoryById.get(product.category_id)?.name ?? "";
    const productMatches = [product.name, product.slug, categoryName].some(
      (value) => value.toLowerCase().includes(normalizedSearch),
    );
    const productVariants = byProduct.get(product.id) ?? [];
    const filteredVariants =
      !normalizedSearch || productMatches
        ? productVariants
        : productVariants.filter((variant) =>
            [
              variant.name,
              variant.sku,
              ...Object.entries(variant.specifications ?? {}).flat(),
            ].some((value) => value.toLowerCase().includes(normalizedSearch)),
          );
    if (normalizedSearch && !productMatches && !filteredVariants.length)
      return [];
    return [{ product, variants: filteredVariants }];
  });
  const rows = filteredProducts.flatMap(({ product, variants }) =>
    variants.map((variant) => ({ product, variant })),
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);
  const from = (current - 1) * pageSize;
  const product = selected?.product;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Product variants</h2>
        {canManageProducts && (
          <Button type="button" disabled={!products.length} aria-haspopup="dialog"
            onClick={(event) => { trigger.current = event.currentTarget; setSelected({}); }}>
            <Plus className="mr-2 size-4" aria-hidden="true" />Add variant
          </Button>
        )}
      </header>
      <div className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_minmax(12rem,30%)] sm:p-4">
        <Input label="Search variants" type="search" value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          placeholder="Product, variant, SKU, or specification"
          leadingIcon={<Search className="size-4" aria-hidden="true" />} />
        <Select label="Category" value={categoryFilter}
          onValueChange={(value) => { setCategoryFilter(value); setPage(1); }}>
          <option value="all">All categories</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {rows.length} {rows.length === 1 ? "variant" : "variants"} · {filteredProducts.length} matching {filteredProducts.length === 1 ? "product" : "products"}
      </p>
      <ProductTable
        showPrice
        canManage={canManageProducts}
        page={current}
        total={rows.length}
        onPageChange={setPage}
        empty={!products.length ? "Create a product before adding variants."
          : !variants.length ? "No variants yet." : "No variants match this search and category."}
        rows={rows.slice(from, from + pageSize).map(({ product, variant }) => {
          function edit(triggerElement: HTMLElement) {
            trigger.current = triggerElement;
            setSelected({ product, variant });
          }
          return {
            id: variant.id,
            product,
            variant,
            price: formatPhp(variant.price_minor),
            status: <ProductStatus positive={variant.active}>{variant.active ? "Active" : "Inactive"}</ProductStatus>,
            onView: canManageProducts ? edit : undefined,
            action: {
              label: "Edit variant",
              icon: <Pencil className="mr-2 size-4" aria-hidden="true" />,
              run: edit,
            },
          };
        })}
      />
      {open && (
        <Modal open placement="right" title={selected.variant ? "Edit variant" : "Add variant"} onClose={closeModal}>
          {!product ? (
            <SearchableSelect label="Product" value="" browseOnFocus placeholder="Search products"
              options={products.map(({ id, name, slug, variantCount }) => ({
                value: id,
                label: name + " · " + slug,
                secondaryText: variantCount + (variantCount === 1 ? " variant" : " variants"),
              }))}
              onChange={(id) => setSelected({ product: products.find((item) => item.id === id) })} />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <CatalogThumbnail src={product.imageUrl} size={48} />
                <p className="min-w-0 flex-1 font-semibold wrap-anywhere">{product.name}</p>
                {!selected.variant && <Button type="button" variant="outline" size="sm" data-admin-cancel
                  onClick={() => setSelected({})}>Change product</Button>}
              </div>
              <VariantEditor key={selected.variant?.id ?? product.id} productId={product.id}
                isEbike={product.product_type === "ebike"} productImagePath={product.image_path}
                variant={selected.variant} onCancel={closeModal} onSaved={closeModal} />
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
