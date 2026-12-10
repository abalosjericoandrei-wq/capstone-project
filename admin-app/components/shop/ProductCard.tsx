"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { getStorefrontStockLabel } from "@/data/commerce/storefront-stock-label";
import { SmartLink } from "@/components/ui/SmartLink";
import { ArrowUpRight, Star } from "lucide-react";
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
  stockBranchName,
  stockBranchId,
}: {
  product: CatalogProduct;
  compactOnNarrow?: boolean;
  loading?: "eager" | "lazy";
  featuredBranches?: { id: string; name: string }[];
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
        query: stockBranchId ? { branch: stockBranchId } : undefined,
      }}
      aria-label={`View product: ${product.name}. ${
        reviewCount
          ? `${averageRating.toFixed(1)} out of 5 stars from ${reviewCount} ${
              reviewCount === 1 ? "review" : "reviews"
            }.`
          : "No reviews yet."
      } ${stockLabel}${stockContext}.`}
      title="Open product details"
      className={`group block overflow-hidden rounded-xl border border-foreground/20 bg-card text-foreground transition hover:border-foreground/40 hover:shadow-md motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        compactOnNarrow ? "min-[320px]:max-[768px]:rounded-lg" : ""
      }`}
    >
      <article>
        <div className="relative">
          <ProductImage
            path={product.image_path}
            alt={product.name}
            className={outOfStock ? "grayscale opacity-75" : undefined}
            loading={loading}
            sizes={
              featuredBranches
                ? "(max-width: 1023px) 256px, 25vw"
                : "(max-width: 1279px) 50vw, 25vw"
            }
          />
          {outOfStock && (
            <div className="pointer-events-none absolute left-2 top-2 sm:left-3 sm:top-3">
              <ProductStockBadge available={false}>{stockLabel}</ProductStockBadge>
            </div>
          )}
          <span
            aria-hidden="true"
            className={`absolute right-3 top-3 inline-flex size-10 items-center justify-center rounded-full bg-card/95 text-foreground shadow-sm ring-1 ring-border transition-colors group-hover:bg-accent group-hover:text-accent-foreground group-focus-visible:bg-accent group-focus-visible:text-accent-foreground ${
              compactOnNarrow
                ? "min-[320px]:max-[768px]:right-2 min-[320px]:max-[768px]:top-2 min-[320px]:max-[768px]:size-8"
                : ""
            }`}
          >
            <ArrowUpRight className="size-5" />
          </span>
        </div>
        <div
          className={`space-y-1 ${compactOnNarrow ? " p-2.5 md:p-5" : " p-4 sm:p-5"}

          `}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`rounded-full bg-secondary px-2.5 py-1 text-xs font-medium capitalize text-secondary-foreground ${
                compactOnNarrow
                  ? "min-[320px]:max-[768px]:px-2 min-[375px]:max-[768px]:text-[8px]"
                  : ""
              }`}
            >
              {product.categoryName ?? "Uncategorized"}
              {product.subcategoryName && ` · ${product.subcategoryName}`}
            </span>
            {product.is_demo && (
              <span className="text-xs font-medium text-muted-foreground">
                Sample listing
              </span>
            )}
          </div>
          <div>
            {reviewCount > 0 ? (
              <div className=" flex flex-wrap items-center gap-x-1.5 min-[375px]:max-[768px]:text-[8px] text-xs">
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
              <p className="mt-1 min-[375px]:max-[768px]:text-[8px] text-xs text-muted-foreground">
                No reviews yet
              </p>
            )}
            <h2
              className={` text-md ${
                compactOnNarrow ? "max-sm:text-xs max-sm:leading-5" : ""
              }`}
            >
              {product.name}
            </h2>
          </div>

          <div className="flex min-w-0 items-center text-sm font-semibold">
            {startingVariant === null ? (
              "Price unavailable"
            ) : (
              <ProductPrice
                priceMinor={startingVariant.price_minor}
                listPriceMinor={startingVariant.list_price_minor}
                className={
                  compactOnNarrow
                    ? "text-base text-primary sm:text-xl"
                    : "text-sm text-primary"
                }
              />
            )}
          </div>

          {monthly !== null && (
            <p className="text-[8px] sm:text-xs font-medium text-muted-foreground">
              Est. {formatPhp(monthly)}/mo · 24 months before fees and interest
            </p>
          )}
        </div>
      </article>
    </SmartLink>
  );
}
