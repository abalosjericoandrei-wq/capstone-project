'use client';

import { useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { AdminTable, AdminTableRow, TableAction } from '../AdminTable';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { TablePagination } from '@/components/ui/TablePagination';
import { listWarrantyReturnsAction } from '@/data/actions/warranty-returns';
import type { AdminCatalogProduct, AdminCatalogVariant } from '@/data/commerce/admin-queries';
import { formatWarrantyTimestamp } from '@/lib/service-warranty';
import { returnDispositions } from '@/lib/warranty-returns';
import { productPageSize, StockThumbnail } from './ProductTable';
import { WarrantyReturnDrawer, ReturnStatus } from './WarrantyReturnCard';

type Cursor = Parameters<typeof listWarrantyReturnsAction>[0];

export function WarrantyReturnsTab({ userId, products, variants }: {
  userId: string;
  products: AdminCatalogProduct[];
  variants: AdminCatalogVariant[];
}) {
  const [search, setSearch] = useState('');
  const [branch, setBranch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const queryKey = ['warranty-returns', userId] as const;
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as Cursor,
    queryFn: async ({ pageParam }) => {
      const result = await listWarrantyReturnsAction(pageParam);
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    getNextPageParam: (last) => last.next,
  });

  const productById = new Map(products.map(product => [product.id, product]));
  const variantById = new Map(variants.map(variant => [variant.id, variant]));
  const rows = (query.data?.pages ?? []).flatMap(batch => batch.rows.map(row => {
    const variant = variantById.get(row.variantId ?? '');
    const product = variant ? productById.get(variant.product_id) : products.find(item => item.name === row.product_name);
    return { ...row, variant: variant?.name, imagePath: variant?.image_path ?? product?.image_path ?? null };
  }));
  const branches = Array.from(new Set(rows.map(row => row.branch_name))).sort();
  const term = search.trim().toLowerCase();
  const filtered = rows.filter(row =>
    (!branch || branch === row.branch_name) &&
    (!status || status === (row.disposition ?? 'held_at_branch')) &&
    (!term || [row.product_name, row.variant, row.original_serial].some(value => value?.toLowerCase().includes(term)))
  );
  const selected = rows.find(row => row.appointment_id === selectedId);
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / productPageSize)));
  const start = (current - 1) * productPageSize;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Non-sellable stock</h2>
      <div className="grid gap-3 rounded-xl border bg-card p-3 sm:p-4 md:grid-cols-[1.5fr_1fr_1fr]">
        <Input label="Search returns" type="search" placeholder="Product, variant, or serial number"
          value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
        <Select label="Branch" value={branch} onValueChange={value => { setBranch(value); setPage(1); }}>
          <option value="">All accessible branches</option>
          {branches.map(name => <option key={name} value={name}>{name}</option>)}
        </Select>
        <Select label="Return status" value={status} onValueChange={value => { setStatus(value); setPage(1); }}>
          <option value="">All statuses</option>
          {Object.entries(returnDispositions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>
      {query.isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">Could not load warranty returns.</p>
          <Button variant="outline" onClick={() => void query.refetch()}>Retry</Button>
        </div>
      )}
      <div ref={results} tabIndex={-1} className="min-w-0 space-y-4 focus:outline-none">
        {(!query.isError || rows.length > 0) && (
          <AdminTable label="Warranty returns" loading={query.isPending}
            columns={['Product / Serial number', 'Branch', 'Received', 'Condition', 'Status', 'Actions']}
            empty={!rows.length ? 'Returned units appear here after staff record their receipt in a warranty exchange.'
              : !filtered.length ? 'No loaded returns match these filters.' : undefined}>
            {filtered.slice(start, start + productPageSize).map(row => (
              <AdminTableRow key={row.appointment_id}>
                <td className="col-span-full">
                  <div className="flex items-center gap-3">
                    <StockThumbnail path={row.imagePath} />
                    <div className="min-w-0 wrap-anywhere">
                      {row.product_name}
                      <span className="block font-mono text-xs text-muted-foreground">{row.original_serial}</span>
                    </div>
                  </div>
                </td>
                <td>{row.branch_name}</td>
                <td><time dateTime={row.received_at}>{formatWarrantyTimestamp(row.received_at)}</time></td>
                <td><p className="line-clamp-2 max-w-xs wrap-anywhere">{row.returned_condition}</p></td>
                <td><ReturnStatus row={row} /></td>
                <td className="col-span-full text-right">
                  <TableAction aria-haspopup="dialog" aria-label={`View details for ${row.original_serial}`}
                    onClick={event => { trigger.current = event.currentTarget; setSelectedId(row.appointment_id); }}>
                    View details
                  </TableAction>
                </td>
              </AdminTableRow>
            ))}
          </AdminTable>
        )}
        {filtered.length > 0 && <TablePagination page={current} total={filtered.length}
          pageSize={productPageSize} onPageChange={setPage} />}
        {query.hasNextPage && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            Filters cover the {rows.length} loaded returns.
            <Button variant="outline" loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}>Load older returns</Button>
          </div>
        )}
      </div>
      {selected && (
        <WarrantyReturnDrawer key={selected.appointment_id} row={selected}
          onClose={() => {
            setSelectedId(undefined);
            requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : results.current)?.focus({ preventScroll: true }));
          }}
          onSaved={saved => {
            client.setQueryData<typeof query.data>(queryKey, current => current && ({
              ...current,
              pages: current.pages.map(batch => ({
                ...batch,
                rows: batch.rows.map(item => item.appointment_id === selected.appointment_id ? { ...item, ...saved } : item),
              })),
            }));
          }} />
      )}
    </div>
  );
}
