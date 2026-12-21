'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminDiscountQueryKey, readAdminDiscounts } from '@/data/commerce/discounts-client';
import { Pencil, Plus, Search } from 'lucide-react';
import { ProductDiscountEditor } from '@/components/admin/commerce/ProductDiscountEditor';
import { Button } from '@/components/ui/Button';
import { AdminTable, AdminTableRow, TableAction } from '../AdminTable';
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
  const statuses = ['All', 'Active', 'Scheduled', 'Expired', 'Disabled'];
  if (status === 'Exhausted' || classified.some(row => row.state === 'Exhausted')) statuses.push('Exhausted');
  const matching = classified.filter(({ discount }) =>
    (kind === 'all' || (kind === 'coupon') === Boolean(discount.coupon_code)) &&
    [discount.name, discount.coupon_code].some(text => text?.toLowerCase().includes(term))
  );
  const rows = matching.filter(row => status === 'All' || row.state === status);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / productPageSize)));
  const from = (current - 1) * productPageSize;

  function close() {
    setSelected(undefined);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }

  return (
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Product discounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage automatic discounts and coupon codes.</p>
        </div>
        {canManageProducts && (
          <Button type="button" aria-haspopup="dialog" onClick={event => {
            trigger.current = event.currentTarget;
            setSelected(null);
          }}>
            <Plus className="mr-2 size-4" aria-hidden="true" />Add discount
          </Button>
        )}
      </header>
      <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Discount status">
          {statuses.map(label => (
            <button key={label} type="button" aria-pressed={status === label}
              className="h-9 shrink-0 whitespace-nowrap rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onClick={() => { setStatus(label); setPage(1); }}>
              {label} <span className="ml-1 tabular-nums">
                {discountsQuery.isPending || now === null ? '…' : label === 'All'
                  ? matching.length : matching.filter(row => row.state === label).length}
              </span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_minmax(12rem,30%)]">
          <Input type="search" label="Search discounts" placeholder="Discount name or coupon code"
            leadingIcon={<Search className="size-4" aria-hidden="true" />} value={search}
            onChange={event => { setSearch(event.target.value); setPage(1); }} />
          <Select label="Discount type" value={kind} onValueChange={value => { setKind(value); setPage(1); }}>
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
      <AdminTable label="Discounts" loading={discountsQuery.isPending}
        columns={['Discount name', 'Discount value', 'Type / Coupon code', 'Applies to', 'Validity period',
          'Redemptions', 'Status', ...(canManageProducts ? ['Actions'] : [])]}
        empty={rows.length ? undefined : discountsQuery.isError ? 'No discount data available.'
          : discounts.length ? 'No discounts match these filters.' : 'No discounts yet.'}>
        {rows.slice(from, from + productPageSize).map(({ discount, state }) => {
          const targets = discount.targets.map(target => {
            if (!target.product_variant_id) return categoryById.get(target.product_category_id ?? '')?.name ?? 'Removed category';
            const variant = variantById.get(target.product_variant_id);
            return variant ? [productById.get(variant.product_id)?.name, variant.name].filter(Boolean).join(' · ') : 'Removed variant';
          });
          return (
            <AdminTableRow key={discount.id}>
              <th scope="row" className="text-left font-medium wrap-anywhere">{discount.name}</th>
              <td className="tabular-nums">{discount.discount_type === 'percentage'
                ? `${discount.value / 100}%` : formatPhp(discount.value)}</td>
              <td>{discount.coupon_code ? <>Coupon code
                <span className="block font-mono text-xs text-muted-foreground wrap-anywhere">{discount.coupon_code}</span>
              </> : 'Automatic'}</td>
              <td title={targets.join(', ')}>
                <span className="block text-xs text-muted-foreground lg:hidden">Applies to</span>
                {targets[0] ?? 'No targets'}{targets.length > 1 && ` +${targets.length - 1} more`}
              </td>
              <td className="text-xs">
                {discount.starts_at ? 'From ' + formatReportDateTime(discount.starts_at) : 'No start date'}
                <span className="block text-muted-foreground">{discount.ends_at ? 'Until ' + formatReportDateTime(discount.ends_at) : 'No expiration'}</span>
              </td>
              <td className="tabular-nums">
                <span className="block text-xs text-muted-foreground lg:hidden">Redemptions</span>
                {discount.redemptions}{discount.max_redemptions != null && ` / ${discount.max_redemptions}`}
              </td>
              <td>{state && <ProductStatus positive={state === 'Active'}>{state}</ProductStatus>}</td>
              {canManageProducts && <td className="text-right">
                <TableAction aria-haspopup="dialog" aria-label={`Edit ${discount.name}`} onClick={event => {
                  trigger.current = event.currentTarget;
                  setSelected(discount);
                }}><Pencil className="mr-2 size-4" aria-hidden="true" />Edit</TableAction>
              </td>}
            </AdminTableRow>
          );
        })}
      </AdminTable>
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
