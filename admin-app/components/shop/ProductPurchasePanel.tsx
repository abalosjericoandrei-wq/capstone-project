"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { getStorefrontStockLabel } from "@/data/commerce/storefront-stock-label";
import { useEffect, useMemo, useState } from "react";
import { AddToCartButton } from "@/components/cart/AddToCartButton";
import { PaymentOptionBadges } from "@/components/shop/PaymentOptionBadges";
import { Button } from "@/components/ui/Button";
import { ProductPaymentTerms } from "@/components/shop/ProductPaymentTerms";
import {
  featuredProductDescription,
  isSrpLabel,
  readSrpMinor,
} from "@/lib/storefront-featured-copy";
import { openSupportChatEvent } from "@/lib/support-chat/open-launcher";
import { ProductReviewStars } from "@/components/shop/ProductReviewStars";
import type { CatalogProduct } from "@/data/commerce/catalog";
import { ProductStockBadge } from "@/components/shop/ProductStockBadge";
import { ProductPrice } from "@/components/shop/ProductPrice";
import { formatPhp } from "@/lib/commerce";

export function ProductPurchasePanel({
  product,
  branches,
  initialBranchId,
  paymentOptions,
  onImagePathChange,
}: {
  product: CatalogProduct;
  branches: { id: string; name: string }[];
  initialBranchId: string;
  paymentOptions: string[];
  onImagePathChange: (path: string | null) => void;
}) {
  const { user } = useAuth();
  const isEbike = product.product_type === "ebike";
  const orderedBranches = [...branches].sort((a, b) => {
    const firstIsMain = /^NJET Main Branch$/i.test(a.name.trim());
    const secondIsMain = /^NJET Main Branch$/i.test(b.name.trim());
    if (firstIsMain !== secondIsMain) return firstIsMain ? -1 : 1;
    return a.name.trim().localeCompare(b.name.trim(), "en-PH");
  });
  const stockedBranches = new Set(
    product.variants.flatMap(({ stockByBranch }) =>
      stockByBranch
        .filter(({ available }) => available)
        .map(({ branchId }) => branchId),
    ),
  );
  const isBranchAvailable = (id: string) =>
    stockedBranches.has(id) && branches.some((branch) => branch.id === id);

  function inStockSelection(preferredVariantId?: string) {
    const preferred = product.variants.find(
      ({ id }) => id === preferredVariantId,
    );
    const availableBranch =
      preferred &&
      branches.find((branch) =>
        preferred.stockByBranch.some(
          (stock) => stock.branchId === branch.id && stock.available,
        ),
      );
    if (preferred && availableBranch)
      return { branch: availableBranch.id, variant: preferred.id };

    for (const branch of branches) {
      const variant = product.variants.find((item) =>
        item.stockByBranch.some(
          (stock) => stock.branchId === branch.id && stock.available,
        ),
      );
      if (variant) return { branch: branch.id, variant: variant.id };
    }
    return null;
  }

  const [chosenBranchId, setBranchId] = useState(initialBranchId);
  const branchId = isBranchAvailable(chosenBranchId) ? chosenBranchId : "";
  const [variantId, setVariantId] = useState("");
  const branchVariants = useMemo(
    () =>
      product.variants.map((variant) => {
        const branchStock = variant.stockByBranch.find(
          (entry) => entry.branchId === branchId,
        );
        return {
          ...variant,
          branchStock,
          available: branchStock?.available ?? false,
        };
      }),
    [branchId, product.variants],
  );
  const selectedVariant =
    branchVariants.find((variant) => variant.id === variantId) ??
    branchVariants.find((variant) => variant.available) ??
    branchVariants[0];
  const recovery =
    branchId && !selectedVariant?.available
      ? inStockSelection(selectedVariant?.id)
      : null;
  const needsBranch =
    !branchId && branches.some(({ id }) => stockedBranches.has(id));
  const stockSummary = branchId
    ? selectedVariant?.branchStock
    : product.stockSummary;
  const specs = Object.entries(selectedVariant?.specifications ?? {});
  const srpSpec = specs.find(([name]) => isSrpLabel(name));
  const srp = srpSpec ? readSrpMinor(srpSpec[1]) : null;
  const visibleSpecs = specs.filter(
    ([name, value]) => name.trim() && value.trim() && !isSrpLabel(name),
  );

  useEffect(() => {
    onImagePathChange(selectedVariant?.image_path ?? product.image_path);
  }, [
    onImagePathChange,
    product.image_path,
    selectedVariant?.id,
    selectedVariant?.image_path,
  ]);

  const changeBranch = (nextBranchId: string) => {
    setBranchId(nextBranchId);
    setVariantId(
      selectedVariant?.stockByBranch.some(
        ({ branchId, available }) => branchId === nextBranchId && available,
      )
        ? selectedVariant.id
        : "",
    );
  };

  const description = featuredProductDescription(product.description);
  const methods = isEbike
    ? paymentOptions
    : paymentOptions.filter(
        (label) => label.trim().toLowerCase() !== "home credit",
      );
  const { averageRating, reviewCount } = product.ratingSummary;

  return (
    <section
      className="min-w-0 space-y-4 text-foreground"
      aria-label="Product details and purchase options"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 wrap-anywhere text-3xl font-bold tracking-tight sm:text-4xl">
            {product.name}
          </h1>
          <ProductStockBadge available={stockSummary?.available ?? false}>
            {getStorefrontStockLabel(stockSummary, Boolean(user))}
          </ProductStockBadge>
        </div>
        {product.is_demo && (
          <p className="text-xs text-muted-foreground">Sample listing</p>
        )}
        {reviewCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <ProductReviewStars rating={averageRating} />
            <span className="font-semibold">{averageRating.toFixed(1)}</span>
            <span className="text-muted-foreground">
              ({reviewCount} {reviewCount === 1 ? "review" : "reviews"})
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No reviews yet</p>
        )}
        {selectedVariant && (
          <>
            <p className="wrap-anywhere text-xs text-muted-foreground">
              SKU: {selectedVariant.sku}
            </p>
            <ProductPrice
              className="text-2xl text-primary sm:text-3xl"
              priceMinor={selectedVariant.price_minor}
              listPriceMinor={selectedVariant.list_price_minor}
              srpMinor={
                srp !== null && srp > selectedVariant.price_minor ? srp : null
              }
              strikeSrp
            />
          </>
        )}
        {description && (
          <p className="whitespace-pre-line wrap-anywhere text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </header>

      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold">Store branch</legend>
        {needsBranch && (
          <p className="text-sm text-muted-foreground">
            Select a branch to see available variants and add to cart.
          </p>
        )}
        {!branches.length && (
          <p className="text-sm text-muted-foreground">No active branches</p>
        )}
        <div className="grid gap-2">
          {orderedBranches.map((branch) => (
            <Button
              key={branch.id}
              type="button"
              onClick={() => changeBranch(branch.id)}
              variant={branchId === branch.id ? "selected" : "outline"}
              aria-pressed={branchId === branch.id}
              disabled={!stockedBranches.has(branch.id)}
              className="h-auto min-h-12 min-w-0 flex items-center justify-between gap-0.5 px-3 py-2 text-left whitespace-normal wrap-anywhere disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
            >
              <div className="flex items-center gap-2">
                {branchId === branch.id && (
                  <span className="text-sm text-primary font-bold">✓</span>
                )}
                {branch.name}
              </div>
              <span
                className={`text-xs font-normal ${stockedBranches.has(branch.id) ? "text-success" : "text-destructive"}`}
              >
                {stockedBranches.has(branch.id) ? "Available" : "Out of stock"}
              </span>
            </Button>
          ))}
        </div>
      </fieldset>

      {branchId && branchVariants.length > 0 && (
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold">Variant</legend>
          <div className="flex flex-wrap gap-2">
            {branchVariants.map((variant) => (
              <Button
                key={variant.id}
                type="button"
                onClick={() => setVariantId(variant.id)}
                variant={
                  selectedVariant?.id === variant.id ? "default" : "outline"
                }
                aria-pressed={selectedVariant?.id === variant.id}
                className="h-auto min-h-10 max-w-full flex-wrap gap-x-2 px-3 whitespace-normal wrap-anywhere"
              >
                <span
                  className={variant.available ? undefined : "line-through"}
                >
                  {variant.name}
                </span>
                <span className="text-xs">
                  {getStorefrontStockLabel(variant.branchStock, Boolean(user))}
                </span>
              </Button>
            ))}
          </div>
        </fieldset>
      )}

      <div data-chat-clearance className="space-y-2">
        {selectedVariant?.available ? (
          <AddToCartButton
            variantId={selectedVariant.id}
            branchId={branchId}
            maxQuantity={selectedVariant.branchStock?.stock ?? null}
            priceMinor={selectedVariant.price_minor}
            branches={branches}
          />
        ) : (
          <div className="grid gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11 w-full"
              disabled
            >
              {needsBranch ? "Select a store branch" : "Out of Stock"}
            </Button>
            {needsBranch ? null : recovery ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full whitespace-normal"
                onClick={() => {
                  setBranchId(recovery.branch);
                  setVariantId(recovery.variant);
                }}
              >
                {recovery.branch === branchId
                  ? "Switch to In-Stock Variant"
                  : "Switch to In-Stock Branch"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full whitespace-normal"
                onClick={() =>
                  window.dispatchEvent(new Event(openSupportChatEvent))
                }
              >
                Ask About Restock via Chat
              </Button>
            )}
          </div>
        )}
        <p className="text-xs leading-5 text-muted-foreground">
          Availability can change until staff confirms your order. Stock is not
          reserved when an order is submitted.
        </p>
      </div>

      {visibleSpecs.length > 0 && (
        <section className="space-y-3 border-t pt-4">
          <h2 className="font-semibold">Specifications</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 wrap-anywhere text-sm sm:grid-cols-3">
            {visibleSpecs.map(([name, value]) => (
              <div key={name}>
                <dt className="text-xs text-muted-foreground">{name}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {selectedVariant &&
        (isEbike || (selectedVariant.available && methods.length > 0)) && (
          <section className="space-y-3 border-t pt-4">
            <h2 className="font-semibold">Payment information</h2>
            {isEbike && (
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Pickup reservation</dt>
                <dd className="text-right font-medium">
                  {formatPhp(selectedVariant.reservation_minor)} per unit
                </dd>
                <dt className="text-muted-foreground">
                  Home Credit downpayment
                </dt>
                <dd className="text-right font-medium">
                  {formatPhp(selectedVariant.home_credit_downpayment_minor)} per
                  unit
                </dd>
              </dl>
            )}
            {selectedVariant.available && methods.length > 0 && (
              <PaymentOptionBadges compact labels={methods} />
            )}
          </section>
        )}
      {isEbike && selectedVariant && selectedVariant.price_minor > 0 && (
        <ProductPaymentTerms
          priceMinor={selectedVariant.price_minor}
          downpaymentMinor={selectedVariant.home_credit_downpayment_minor}
        />
      )}
    </section>
  );
}
