"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { getStorefrontStockLabel } from "@/data/commerce/storefront-stock-label";
import { SmartLink } from "@/components/ui/SmartLink";
import { Star } from "lucide-react";
import type { CatalogProduct } from "@/data/commerce/catalog";
import { ProductImage } from "@/components/shop/ProductImage";
import { ProductStockBadge } from "@/components/shop/ProductStockBadge";
import { getStartingVariant } from "@/data/commerce/storefront-starting-variant";
import { formatPhp } from "@/lib/commerce";
import { ProductPrice } from "@/components/shop/ProductPrice";

export function ProductCard({
  product,
  compactOnNarrow = false,
  loading,
  featuredBranches,
  catalogQuery,
  stockBranchName,
  stockBranchId,
}: {
  product: CatalogProduct;
  compactOnNarrow?: boolean;
  loading?: "eager" | "lazy";
  featuredBranches?: { id: string; name: string }[];
  catalogQuery?: Record<string, string>;
  stockBranchName?: string;
  stockBranchId?: string;
}) {
  const { user } = useAuth();
  const startingVariant = getStartingVariant(product);
  const monthly =
    product.product_type === "ebike" &&
    startingVariant &&
    !product.is_demo &&
    startingVariant.price_minor > 0
      ? Math.round(
          Math.max(
            0,
            startingVariant.price_minor -
              startingVariant.home_credit_downpayment_minor,
          ) / 24,
        )
      : null;
  const { averageRating, reviewCount } = product.ratingSummary;
  const outOfStock = !product.stockSummary.available;
  const stockLabel = getStorefrontStockLabel(
    product.stockSummary,
    Boolean(user),
  );
  const showsTotal =
    Boolean(user) &&
    product.stockSummary.available &&
    product.stockSummary.stock !== null;
  const stockContext = stockBranchName
    ? ` at ${stockBranchName}`
    : showsTotal
      ? " across branches"
      : "";

  return (
    <SmartLink prefetch={false}
      href={{
        pathname: `/shop/view-product/${product.slug}`,
        query: stockBranchId ? { ...catalogQuery, branch: stockBranchId } : catalogQuery,
      }}
      aria-label={`View product: ${product.name}. ${
        reviewCount
          ? `${averageRating.toFixed(1)} out of 5 stars from ${reviewCount} ${
              reviewCount === 1 ? "review" : "reviews"
            }.`
          : "No reviews yet."
      } ${stockLabel}${stockContext}.`}
      title="Open product details"
      className="block min-w-0 overflow-hidden rounded-xl border bg-card text-foreground transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <article className="flex h-full flex-col">
        <div className="relative">
          <ProductImage
            path={product.image_path}
            alt={product.name}
            loading={loading}
            sizes={
              featuredBranches
                ? "(max-width: 1023px) 256px, 25vw"
                : "(max-width: 359px) 100vw, (max-width: 1023px) 50vw, 25vw"
            }
          />
          {outOfStock && (
            <div className="pointer-events-none absolute left-2 top-2 sm:left-3 sm:top-3 [&>span]:text-xs">
              <ProductStockBadge available={false}>{stockLabel}</ProductStockBadge>
            </div>
          )}
        </div>
        <div className={`flex flex-1 flex-col gap-1 wrap-anywhere ${compactOnNarrow ? "p-3 sm:p-4" : "p-4 sm:p-5"}`}>
          <p className="text-xs text-muted-foreground">
            {product.categoryName ?? "Uncategorized"}
            {product.subcategoryName && ` · ${product.subcategoryName}`}
            {product.is_demo && " · Sample listing"}
          </p>
          <h2 className="text-base font-semibold leading-snug sm:text-lg">{product.name}</h2>
          <div>
            {reviewCount > 0 ? (
              <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                <span
                  className="inline-flex items-center gap-0.5 text-[#d99b26]"
                  aria-hidden="true"
                >
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Star
                      key={value}
                      className={`size-2.5 sm:size-3 ${averageRating >= value ? "fill-current" : ""}`}
                    />
                  ))}
                </span>
                <span className="whitespace-nowrap">
                  <span className="font-medium">
                    {averageRating.toFixed(1)}
                  </span>{" "}
                  <span className="text-muted-foreground">({reviewCount})</span>
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No reviews yet
              </p>
            )}
          </div>
          <div className="mt-auto min-w-0 pt-2 text-sm font-semibold">
            {startingVariant === null ? (
              "Price unavailable"
            ) : (
              <ProductPrice
                priceMinor={startingVariant.price_minor}
                listPriceMinor={startingVariant.list_price_minor}
                className="text-base text-primary sm:text-xl"
              />
            )}
          </div>

          {monthly !== null && (
            <p className="text-xs leading-4 text-muted-foreground">
              Est. {formatPhp(monthly)}/mo · 24 months before fees and interest
            </p>
          )}
        </div>
      </article>
    </SmartLink>
  );
}
