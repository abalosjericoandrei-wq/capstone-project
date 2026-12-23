'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminDiscountQueryKey, readAdminDiscounts } from '@/data/commerce/discounts-client';
import { Pencil, Plus, Search } from 'lucide-react';
import { ProductDiscountEditor } from '@/components/admin/commerce/ProductDiscountEditor';
import { Button } from '@/components/ui/Button';
import { TableAction } from '../AdminTable';
import { ProductResults } from './ProductResults';
import { StatusNavigation } from '../StatusNavigation';
import { ProductStatus, productPageSize } from './ProductTable';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { TablePagination } from '@/components/ui/TablePagination';
import { formatPhp } from '@/lib/commerce';
import { formatReportDateTime } from '@/lib/reports/order-sales-format';
import { getDiscountStatus } from '@/lib/product-discount-status';
import type { ProductDiscountAdminRow } from '@/lib/validations/product-discount';
import type { Database } from '@/types/database';

type Product = Database['public']['Tables']['products']['Row'];
type Variant = Database['public']['Tables']['product_variants']['Row'];
type Category = Database['public']['Tables']['product_categories']['Row'];

const statusTabs = ['All', 'Active', 'Scheduled', 'Expired', 'Disabled'].map(label => ({ id: label, label }));
const exhaustedTabs = [...statusTabs, { id: 'Exhausted', label: 'Exhausted' }];

const emptyDiscounts: ProductDiscountAdminRow[] = [];

export function ProductDiscountsTab({
  userId,
  products,
  variants,
  categories,
  canManageProducts,
}: {
  userId: string;
  products: Product[];
  variants: Variant[];
  categories: Category[];
  canManageProducts: boolean;
}) {
  const discountsQuery = useQuery({
    queryKey: [...adminDiscountQueryKey, userId],
    queryFn: readAdminDiscounts,
    staleTime: 30_000,
    retry: false,
  });
  const discounts = discountsQuery.data ?? emptyDiscounts;
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<ProductDiscountAdminRow | null | undefined>();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const boundaries = discounts
      .filter((discount) => discount.active)
      .flatMap((discount) => [discount.starts_at, discount.ends_at])
      .flatMap((date) => date ? [Date.parse(date)] : []);

    const refresh = () => {
      const current = Date.now();
      setNow(current);
      const next = Math.min(...boundaries.filter((boundary) => boundary > current));
      if (Number.isFinite(next)) {
        timer = window.setTimeout(refresh, Math.min(next - current, 2_147_483_647));
      }
    };
    let timer = window.setTimeout(refresh, 0);
    return () => window.clearTimeout(timer);
  }, [discounts]);

  const productById = new Map(products.map((product) => [product.id, product]));
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');
  const [page, setPage] = useState(1);
  const trigger = useRef<HTMLButtonElement>(null);
  const term = search.trim().toLowerCase();
  const classified = discounts.map(discount => {
    const state = now === null ? null : getDiscountStatus(discount, now);
    return { discount, state: state === 'Inactive' ? 'Disabled' : state };
  });
  const tabs = status === 'Exhausted' || classified.some(row => row.state === 'Exhausted') ? exhaustedTabs : statusTabs;
  const matching = classified.filter(({ discount }) =>
    (kind === 'all' || (kind === 'coupon') === Boolean(discount.coupon_code)) &&
    [discount.name, discount.coupon_code].some(text => text?.toLowerCase().includes(term))
  );
  const counts = discountsQuery.isPending || now === null ? undefined : Object.fromEntries(
    tabs.map(({ id }) => [id, id === 'All' ? matching.length : matching.filter(row => row.state === id).length])
  );
  const rows = matching.filter(row => status === 'All' || row.state === status);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / productPageSize)));
  const from = (current - 1) * productPageSize;

  function close() {
    setSelected(undefined);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }

  return (
    <div className="@container min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Product discounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage automatic discounts and coupon codes.</p>
        </div>
        {canManageProducts && (
          <Button type="button" className="shrink-0" aria-haspopup="dialog" onClick={event => {
            trigger.current = event.currentTarget;
            setSelected(null);
          }}>
            <Plus className="mr-2 size-4" aria-hidden="true" />Add discount
          </Button>
        )}
      </header>
      <div className="space-y-3 rounded-xl border bg-card p-3">
        <StatusNavigation label="Discount status" tabs={tabs} counts={counts} selected={status}
          onChange={label => { setStatus(label); setPage(1); }} />
        <div className="grid gap-3 @min-[36rem]:grid-cols-[1fr_minmax(12rem,30%)]">
          <div className="@container relative min-w-0">
            <Input type="search" label="Search discounts" placeholder="Search discounts"
              className="@min-[17.5rem]:placeholder:text-transparent"
              aria-description="Search by discount name or coupon code"
              leadingIcon={<Search className="size-4" aria-hidden="true" />} value={search}
              onChange={event => { setSearch(event.target.value); setPage(1); }} />
            {!search && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-11 items-center truncate pl-10 pr-3 text-base text-muted-foreground md:pointer-fine:text-sm @min-[17.5rem]:flex">
                Discount name or coupon code
              </span>
            )}
          </div>
          <Select label="Discount type" className="min-h-11" containerClassName="[&_label]:mb-1.5" value={kind} onValueChange={value => { setKind(value); setPage(1); }}>
            <option value="all">All types</option>
            <option value="automatic">Automatic</option>
            <option value="coupon">Coupon code</option>
          </Select>
        </div>
      </div>
      {discountsQuery.isError && (
        <p className="text-sm text-destructive" role="alert">
          Discounts could not be refreshed. <Button type="button" variant="outline" size="sm" onClick={() => void discountsQuery.refetch()}>Retry</Button>
        </p>
      )}
      <ProductResults label="Discounts" loading={discountsQuery.isPending}
        columns={['Discount name', 'Discount value', 'Type / Coupon code', 'Applies to', 'Validity period',
          'Redemptions', 'Status', ...(canManageProducts ? ['Actions'] : [])]}
        empty={rows.length ? undefined : discountsQuery.isError ? 'No discount data available.'
          : discounts.length ? 'No discounts match these filters.' : 'No discounts yet.'}
        rows={rows.slice(from, from + productPageSize).map(({ discount, state }) => {
          const targets = discount.targets.map(target => {
            if (!target.product_variant_id) return categoryById.get(target.product_category_id ?? '')?.name ?? 'Removed category';
            const variant = variantById.get(target.product_variant_id);
            return variant ? [productById.get(variant.product_id)?.name, variant.name].filter(Boolean).join(' · ') : 'Removed variant';
          });
          const value = discount.discount_type === 'percentage' ? `${discount.value / 100}%` : formatPhp(discount.value);
          const type = discount.coupon_code ? <><span className="whitespace-nowrap">Coupon code</span>
            <span className="block font-mono text-xs text-muted-foreground wrap-anywhere">{discount.coupon_code}</span>
          </> : 'Automatic';
          const applies = <span title={targets.join(', ')}>
            {targets[0] ?? 'No targets'}{targets.length > 1 && ` +${targets.length - 1} more`}
          </span>;
          const validity = <>
            <span>{discount.starts_at ? 'From ' + formatReportDateTime(discount.starts_at) : 'No start date'}</span>
            <span className="text-muted-foreground">{discount.ends_at ? 'Until ' + formatReportDateTime(discount.ends_at) : 'No expiration'}</span>
          </>;
          const redeemed = <span className="tabular-nums">{discount.redemptions}
            {discount.max_redemptions != null && ` / ${discount.max_redemptions}`}</span>;
          return {
            id: discount.id,
            heading: <>
              <strong className="font-semibold">{discount.name}</strong>
              <p className="text-base font-semibold tabular-nums">{value}</p>
            </>,
            status: state && <ProductStatus positive={state === 'Active'}>{state}</ProductStatus>,
            fields: <>
              <div><dt>Discount type</dt><dd>{type}</dd></div>
              <div><dt>Applies to</dt><dd>{applies}</dd></div>
              <div><dt>Redemptions</dt><dd>{redeemed}</dd></div>
              <div className="col-span-full">
                <dt>Validity period</dt>
                <dd className="flex flex-wrap gap-x-4 gap-y-0.5">{validity}</dd>
              </div>
            </>,
            cells: <>
              <th scope="row" className="min-w-36 text-left font-medium">{discount.name}</th>
              <td className="whitespace-nowrap tabular-nums">{value}</td>
              <td>{type}</td>
              <td>{applies}</td>
              <td className="min-w-40 text-xs [&>span]:block [&>span]:whitespace-nowrap">{validity}</td>
              <td className="whitespace-nowrap">{redeemed}</td>
            </>,
            action: canManageProducts && (
              <TableAction aria-haspopup="dialog" aria-label={`Edit ${discount.name}`} onClick={event => {
                trigger.current = event.currentTarget;
                setSelected(discount);
              }}><Pencil className="mr-2 size-4" aria-hidden="true" />Edit</TableAction>
            ),
          };
        })} />
      {rows.length > 0 && <TablePagination page={current} pageSize={productPageSize} total={rows.length} onPageChange={setPage} />}
      {canManageProducts && selected !== undefined && (
        <ProductDiscountEditor discount={selected ?? undefined} products={products} variants={variants}
          categories={categories} onCancel={close} onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: adminDiscountQueryKey });
            close();
          }} />
      )}
    </div>
  );
}
