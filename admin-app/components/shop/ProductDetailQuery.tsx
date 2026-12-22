"use client";

import Link from "next/link";
import { ProductPurchasePanel } from "@/components/shop/ProductPurchasePanel";
import { ProductDetailSkeleton } from "@/components/shop/ProductDetailSkeleton";
import { Button } from "@/components/ui/Button";
import { ProductImage } from "@/components/shop/ProductImage";
import dynamic from "next/dynamic";
import type { CatalogData, CatalogProduct } from "@/data/commerce/catalog";
import {
  StorefrontCatalogQueryError,
  useStorefrontCatalogQuery,
} from "@/data/commerce/storefront-catalog-client";

import { Suspense, useState, type ComponentProps } from "react";
import { useSearchParams } from "next/navigation";

const ProductReviewsSection = dynamic(
  () =>
    import("@/components/shop/ProductReviewsSection").then(
      (module) => module.ProductReviewsSection,
    ),
  { loading: () => <div className="min-h-48 rounded-xl border bg-card" /> },
);

export function ProductDetailQuery({
  slug,
  initialData,
  paymentOptions,
}: {
  slug: string;
  initialData?: CatalogData;
  paymentOptions: string[];
}) {
  const query = useStorefrontCatalogQuery(slug, initialData);

  if (!query.data && query.isPending) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <BackLink />
        <ProductDetailSkeleton />
      </div>
    );
  }

  if (!query.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <section
          className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5"
          role="alert"
        >
          <div>
            <h1 className="font-semibold">Product details are unavailable</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {query.error instanceof StorefrontCatalogQueryError
                ? query.error.message
                : "Try reloading this page."}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void query.refetch();
            }}
          >
            Try again
          </Button>
        </section>
      </div>
    );
  }

  const product = query.data.products[0];
  if (!product) {
    return (
      <div className="space-y-6">
        <BackLink />
        <section className="rounded-xl border border-foreground/20 bg-card text-foreground p-5">
          <h1 className="font-semibold">Product not found</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This product may no longer be available.
          </p>
        </section>
      </div>
    );
  }

  return (
    <ProductDetailContent
      key={product.id}
      product={product}
      branches={query.data.branches}
      paymentOptions={paymentOptions}
      isRefreshingError={query.isError}
    />
  );
}

function ProductDetailContent({
  product,
  branches,
  paymentOptions,
  isRefreshingError,
}: {
  product: CatalogProduct;
  branches: { id: string; name: string }[];
  paymentOptions: string[];
  isRefreshingError: boolean;
}) {
  const [imagePath, setImagePath] = useState(product.image_path);
  const photos = [
    ...new Set(
      [
        product.image_path,
        ...product.variants.map((variant) => variant.image_path),
      ].filter((path): path is string => Boolean(path)),
    ),
  ];
  const activePhoto =
    imagePath && photos.includes(imagePath) ? imagePath : photos[0];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {isRefreshingError && (
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
          role="alert"
        >
          Could not refresh product availability. Cached details are still
          shown.
        </p>
      )}
      <Suspense fallback={<BackLink />}>
        <ProductBreadcrumb product={product} />
      </Suspense>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10">
        <div className="flex min-w-0 flex-col-reverse gap-3 sm:flex-row lg:sticky lg:top-28">
          {photos.length > 1 && (
            <div
              aria-label="Product photos"
              role="group"
              className="flex shrink-0 gap-2 overflow-x-auto p-1 sm:max-h-[min(24rem,calc(100dvh-8rem))] sm:flex-col sm:overflow-y-auto"
            >
              {photos.map((photo, index) => (
                <Button
                  key={photo}
                  type="button"
                  size={null}
                  variant={null}
                  aria-label={`Show product photo ${index + 1}`}
                  aria-pressed={photo === activePhoto}
                  onClick={() => setImagePath(photo)}
                  className={`size-14 shrink-0 overflow-hidden rounded-lg border bg-card ${photo === activePhoto ? "border-foreground" : "border-border"}`}
                >
                  <ProductImage
                    path={photo}
                    alt=""
                    sizes="56px"
                    className="size-full"
                  />
                </Button>
              ))}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <ProductImage
              path={activePhoto ?? null}
              alt={product.name}
              preload={imagePath === product.image_path}
              sizes="(max-width: 639px) 100vw, (max-width: 1023px) calc(100vw - 120px), (max-width: 1280px) 45vw, 520px"
              className="w-full rounded-xl lg:max-h-[calc(100dvh-8rem)]"
            />
          </div>
        </div>
        <Suspense
          fallback={
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {product.name}
            </h1>
          }
        >
          <ProductPurchaseBranchQuery
            product={product}
            branches={branches}
            paymentOptions={paymentOptions}
            onImagePathChange={setImagePath}
          />
        </Suspense>
      </div>
      <ProductReviewsSection productId={product.id} />
    </div>
  );
}
function ProductPurchaseBranchQuery(
  props: Omit<ComponentProps<typeof ProductPurchasePanel>, "initialBranchId">,
) {
  const branch = useSearchParams().get("branch") ?? "";
  return (
    <ProductPurchasePanel key={branch} {...props} initialBranchId={branch} />
  );
}

function ProductBreadcrumb({ product }: { product: CatalogProduct }) {
  const params = useSearchParams();
  const query = Object.fromEntries([...params].filter(([key]) =>
    ["branch", "category", "subcategory", "sort", "q", "page", "inStock"].includes(key),
  ));
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere">
        <li><Link prefetch={false} href={{ pathname: "/catalog", query }} className="hover:underline">Catalog</Link></li>
        {product.categoryName && (
          <li className="flex items-center gap-2">
            <span aria-hidden="true">/</span>
            <Link prefetch={false} className="hover:underline"
              href={{ pathname: "/catalog", query: { category: product.category_id, ...(query.branch && { branch: query.branch }) } }}>
              {product.categoryName}
            </Link>
          </li>
        )}
        <li aria-current="page" className="flex items-center gap-2 text-foreground">
          <span aria-hidden="true">/</span>{product.name}
        </li>
      </ol>
    </nav>
  );
}

function BackLink() {
  return (
    <Link prefetch={false}
      href="/catalog"
      className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      Catalog
    </Link>
  );
}
