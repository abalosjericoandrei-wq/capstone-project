"use client";

import dynamic from 'next/dynamic';

import { useState } from "react";
import { Pencil, Plus, Search } from "lucide-react";
import { CatalogThumbnail } from "@/components/admin/commerce/CatalogThumbnail";
import { ProductCategoryManager } from "@/components/admin/commerce/ProductCategoryManager";
import { ProductSubcategoryManager } from "@/components/admin/commerce/ProductSubcategoryManager";
import { Button } from "@/components/ui/Button";
import { AdminTable, AdminTableRow, TableAction } from "../AdminTable";
import { ProductStatus, productPageSize } from "./ProductTable";
import { TablePagination } from "@/components/ui/TablePagination";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import type { AdminCatalogProduct } from "@/data/commerce/admin-queries";
import type { Database } from "@/types/database";

type Category = Database["public"]["Tables"]["product_categories"]["Row"];
type Subcategory = Database["public"]["Tables"]["product_subcategories"]["Row"];

const ProductEditor = dynamic(() => import('./ProductEditor').then((module) => module.ProductEditor));

export function ProductCatalogTab({
  products,
  categories,
  subcategories,
  canManageProducts,
  onCreateProduct,
}: {
  products: AdminCatalogProduct[];
  categories: Category[];
  subcategories: Subcategory[];
  canManageProducts: boolean;
  onCreateProduct: () => void;
}) {
  const [editing, setEditing] = useState<AdminCatalogProduct | null>(null);
  const [page, setPage] = useState(1);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [subcategoryManagerOpen, setSubcategoryManagerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const closeModal = () => setEditing(null);
  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const subcategoryById = new Map(
    subcategories.map((subcategory) => [subcategory.id, subcategory]),
  );
  const normalizedSearch = search.trim().toLowerCase();
  const filteredProducts = products.filter((product) => {
    const category = categoryById.get(product.category_id);
    const subcategory = product.subcategory_id
      ? subcategoryById.get(product.subcategory_id)
      : null;
    const matchesCategory =
      categoryFilter === "all" || product.category_id === categoryFilter;
    const matchesSearch =
      !normalizedSearch ||
      [product.name, product.slug, category?.name, subcategory?.name].some(
        (value) => value?.toLowerCase().includes(normalizedSearch),
      );
    return matchesCategory && matchesSearch;
  });

  const total = filteredProducts.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / productPageSize)));
  const start = (current - 1) * productPageSize;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Product catalog</h2>
        {canManageProducts && (
          <div className="flex flex-wrap gap-2">
            <ProductCategoryManager categories={categories}
              open={categoryManagerOpen} onOpenChange={setCategoryManagerOpen} />
            <ProductSubcategoryManager categories={categories} subcategories={subcategories}
              open={subcategoryManagerOpen} onOpenChange={setSubcategoryManagerOpen} />
            <Button type="button" size="sm" onClick={onCreateProduct}>
              <Plus className="mr-1 size-4" aria-hidden="true" />
              Create product
            </Button>
          </div>
        )}
      </header>
      <div className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_minmax(12rem,30%)] sm:p-4">
        <Input label="Search products" type="search" value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          placeholder="Name, slug, or subcategory"
          leadingIcon={<Search className="size-4" aria-hidden="true" />} />
        <Select label="Category" value={categoryFilter}
          onValueChange={(value) => { setCategoryFilter(value); setPage(1); }}>
          <option value="all">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </Select>
      </div>
      <AdminTable label="Product catalog"
        columns={["Product", "Category", "Variants", "Status", ...(canManageProducts ? ["Actions"] : [])]}
        empty={!products.length ? "No products have been added yet."
          : !total ? "No products match this search and category." : undefined}>
        {filteredProducts.slice(start, start + productPageSize).map((product) => (
          <AdminTableRow key={product.id}>
            <td className="col-span-full">
              <div className="flex items-center gap-3">
                <CatalogThumbnail src={product.imageUrl} size={40} />
                <div className="min-w-0 wrap-anywhere">
                  {product.name}
                  <p className="text-xs text-muted-foreground">/{product.slug}{product.is_demo && " (sample)"}</p>
                </div>
              </div>
            </td>
            <td>
              {categoryById.get(product.category_id)?.name ?? "Uncategorized"}
              <p className="text-xs text-muted-foreground">
                {(product.subcategory_id && subcategoryById.get(product.subcategory_id)?.name) ?? "No subcategory"}
              </p>
            </td>
            <td className="tabular-nums">
              {product.variantCount}
              <span className="lg:hidden">{product.variantCount === 1 ? " variant" : " variants"}</span>
            </td>
            <td>
              <ProductStatus positive={product.active}>{product.active ? "Active" : "Inactive"}</ProductStatus>
            </td>
            {canManageProducts && (
              <td className="text-right sm:max-lg:col-span-full">
                <TableAction aria-label={"Edit " + product.name} aria-haspopup="dialog" onClick={() => setEditing(product)}>
                  <Pencil className="mr-2 size-4" aria-hidden="true" />Edit
                </TableAction>
              </td>
            )}
          </AdminTableRow>
        ))}
      </AdminTable>
      {total > 0 && (
        <TablePagination page={current} pageSize={productPageSize} total={total} itemName="product" onPageChange={setPage} />
      )}
      <Modal open={editing !== null} title="Edit product" placement="right" onClose={closeModal}>
        {editing && (
          <ProductEditor key={editing.id} product={editing} categories={categories}
            subcategories={subcategories} onCancel={closeModal} onSaved={closeModal} />
        )}
      </Modal>
    </div>
  );
}
