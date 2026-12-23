"use client";

import dynamic from "next/dynamic";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ProductCatalogTab } from "@/components/admin/commerce/ProductCatalogTab";
import { RealtimeStatus } from "@/components/realtime/RealtimeStatus";
import type { RealtimeConnectionState } from "@/types/realtime";
import { Modal } from "@/components/ui/Modal";
import type { AdminCatalogProduct, AdminCatalogVariant } from "@/data/commerce/admin-queries";
import type { Database } from "@/types/database";

type Category = Database["public"]["Tables"]["product_categories"]["Row"];
type Subcategory = Database["public"]["Tables"]["product_subcategories"]["Row"];
const PRODUCT_TABS = [
  { id: "catalog", label: "Product Catalog" },
  { id: "variants", label: "Variants" },
  { id: "stock", label: "Stocks" },
  { id: "non-sellable", label: "Non-sellable stocks" },
  { id: "discounts", label: "Discounts" },
  { id: "reviews", label: "Reviews" },
] as const;

type ProductTab = (typeof PRODUCT_TABS)[number]["id"];

const ProductEditor = dynamic(() =>
  import("./ProductEditor").then((module) => module.ProductEditor),
);
const ProductStockPanel = dynamic(() =>
  import("./ProductStockPanel").then((module) => module.ProductStockPanel),
);
const ProductVariantsTab = dynamic(() =>
  import("./ProductVariantsTab").then((module) => module.ProductVariantsTab),
);
const ProductDiscountsTab = dynamic(() =>
  import("./ProductDiscountsTab").then((module) => module.ProductDiscountsTab),
);
const WarrantyReturnsTab = dynamic(() =>
  import("./WarrantyReturnsTab").then((module) => module.WarrantyReturnsTab),
);
const ProductReviewsTab = dynamic(() =>
  import("./ProductReviewsTab").then((module) => module.ProductReviewsTab),
);

export function ProductManager({
  openStock = false,
  realtimeState,
  products,
  variants,
  categories,
  subcategories,
  userId,
  canManageProducts,
  canModerateProductReviews,
  isBranchScopedStaff,
  assignedBranchId,
}: {
  openStock?: boolean;
  realtimeState: RealtimeConnectionState;
  products: AdminCatalogProduct[];
  variants: AdminCatalogVariant[];
  categories: Category[];
  subcategories: Subcategory[];
  userId: string;
  canManageProducts: boolean;
  canModerateProductReviews: boolean;
  isBranchScopedStaff: boolean;
  assignedBranchId: string | null;
}) {
  const [activeTab, setActiveTab] = useState<ProductTab>(openStock ? "stock" : "catalog");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const tabListRef = useRef<HTMLDivElement>(null);
  const selectedTab =
    activeTab === "reviews" && !canModerateProductReviews
      ? "catalog"
      : activeTab === "non-sellable" && !canManageProducts
        ? "catalog"
        : activeTab;
  const tabs = PRODUCT_TABS.filter(
    (tab) =>
      (tab.id !== "reviews" || canModerateProductReviews) &&
      (tab.id !== "non-sellable" || canManageProducts),
  );

  useLayoutEffect(() => {
    const container = tabListRef.current;
    const active = container?.querySelector<HTMLButtonElement>('button[aria-selected="true"]');
    if (!container || !active) return;

    const reveal = () => {
      const bounds = container.getBoundingClientRect();
      const button = active.getBoundingClientRect();
      if (button.left < bounds.left) container.scrollLeft += button.left - bounds.left;
      else if (button.right > bounds.right) container.scrollLeft += button.right - bounds.right;
    };

    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    container.querySelectorAll("button").forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [selectedTab, tabs.length]);

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (index + 1) % tabs.length;
        break;
      case "ArrowLeft":
        nextIndex = (index - 1 + tabs.length) % tabs.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextTab = tabs[nextIndex].id;
    setActiveTab(nextTab);
    document.getElementById(`product-${nextTab}-tab`)?.focus();
  }

  return (
    <div data-product-workspace className="min-w-0 space-y-4">
      {selectedTab !== "stock" && <div className="flex lg:absolute lg:right-0 lg:top-1 lg:justify-end"><RealtimeStatus state={realtimeState} /></div>}
      <div
        ref={tabListRef}
        role="tablist"
        aria-label="Product management"
        className="scrollbar-hidden flex min-w-0 max-w-full gap-1 xl:gap-2 overflow-x-auto overscroll-x-contain whitespace-nowrap border-b"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            id={`product-${tab.id}-tab`}
            type="button"
            role="tab"
            aria-selected={selectedTab === tab.id}
            aria-controls={`product-${tab.id}-panel`}
            tabIndex={selectedTab === tab.id ? 0 : -1}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
            className={`min-h-11 shrink-0 border-b-2 px-2 py-2 text-sm xl:px-4 xl:py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
              selectedTab === tab.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section
        id="product-catalog-panel"
        role="tabpanel"
        aria-labelledby="product-catalog-tab"
        tabIndex={0}
        hidden={selectedTab !== "catalog"}
      >
        {selectedTab === "catalog" && (
          <ProductCatalogTab
            products={products}
            categories={categories}
            subcategories={subcategories}
            canManageProducts={canManageProducts}
            onCreateProduct={() => setCreateModalOpen(true)}
          />
        )}
      </section>
      <section
        id="product-variants-panel"
        role="tabpanel"
        aria-labelledby="product-variants-tab"
        tabIndex={0}
        hidden={selectedTab !== "variants"}
      >
        {selectedTab === "variants" && (
          <ProductVariantsTab
            products={products}
            variants={variants}
            categories={categories}
            canManageProducts={canManageProducts}
          />
        )}
      </section>
      <section
        id="product-stock-panel"
        role="tabpanel"
        aria-labelledby="product-stock-tab"
        tabIndex={0}
        hidden={selectedTab !== "stock"}
      >
        {selectedTab === "stock" && (
          <ProductStockPanel
            userId={userId}
            products={products}
            variants={variants}
            canManageProducts={canManageProducts}
            isBranchScopedStaff={isBranchScopedStaff}
            assignedBranchId={assignedBranchId}
          />
        )}
      </section>
      {canManageProducts && (
        <section
          id="product-non-sellable-panel"
          role="tabpanel"
          aria-labelledby="product-non-sellable-tab"
          tabIndex={0}
          hidden={selectedTab !== "non-sellable"}
        >
          {selectedTab === "non-sellable" && (
            <WarrantyReturnsTab products={products} variants={variants} userId={userId} />
          )}
        </section>
      )}
      <section
        id="product-discounts-panel"
        role="tabpanel"
        aria-labelledby="product-discounts-tab"
        tabIndex={0}
        hidden={selectedTab !== "discounts"}
      >
        {selectedTab === "discounts" && (
          <ProductDiscountsTab
            userId={userId}
            products={products}
            variants={variants}
            categories={categories}
            canManageProducts={canManageProducts}
          />
        )}
      </section>
      {canModerateProductReviews && (
        <section
          id="product-reviews-panel"
          role="tabpanel"
          aria-labelledby="product-reviews-tab"
          tabIndex={0}
          hidden={selectedTab !== "reviews"}
        >
          {selectedTab === "reviews" && <ProductReviewsTab userId={userId} />}
        </section>
      )}

      <Modal
        open={createModalOpen}
        title="Create product"
        placement="right"
        onClose={() => setCreateModalOpen(false)}
      >
        {createModalOpen && (
          <ProductEditor
            categories={categories}
            subcategories={subcategories}
            onCancel={() => setCreateModalOpen(false)}
            onSaved={() => setCreateModalOpen(false)}
          />
        )}
      </Modal>
    </div>
  );
}
