'use client';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Check, Search } from 'lucide-react';
import { Select } from '@/components/ui/Select';

export type ShopSort = 'featured' | 'price-asc' | 'price-desc';

export function ShopFiltersPanel({
  idPrefix,
  branch,
  branches,
  onBranchChange,
  search,
  onSearchChange,
  className,
  inStockOnly,
  onInStockChange,
  sort,
  onSortChange,
}: {
  idPrefix: string;
  branch: string;
  branches: { id: string; name: string }[];
  onBranchChange: (value: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  className: string;
  inStockOnly: boolean;
  onInStockChange: (value: boolean) => void;
  sort: ShopSort;
  onSortChange: (value: ShopSort) => void;
}) {
  const searchId = `${idPrefix}-search`;

  return (
    <aside
      id={`${idPrefix}-panel`}
      aria-labelledby={`${idPrefix}-title`}
      className={`rounded-xl border bg-card p-4 ${className}`}
    >
      <h2 id={`${idPrefix}-title`} className="font-semibold">
        Find a product
      </h2>
      <div className="mt-4 space-y-4">
        <Input id={searchId} type="search" label="Search" value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Name or description" leadingIcon={<Search className="size-4" />} />
        <Select id={`${idPrefix}-branch`} label="Branch" value={branch}
          onValueChange={onBranchChange} className="min-h-11 bg-background">
          <option value="all">All Branches</option>
          {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </Select>
        <Button type="button" aria-pressed={inStockOnly}
          variant={inStockOnly ? 'secondary' : 'outline'} className="min-h-11 w-full justify-start gap-2"
          onClick={() => onInStockChange(!inStockOnly)}>
          <span className="grid size-4 shrink-0 place-items-center rounded border border-current" aria-hidden="true">
            {inStockOnly && <Check className="size-3" />}
          </span>
          In stock only
        </Button>
        <Select
          id={`${idPrefix}-sort`}
          label="Sort"
          value={sort}
          onValueChange={(value) => onSortChange(value as ShopSort)}
          className="min-h-11 bg-background"
        >
          <option value="featured">Featured</option>
          <option value="price-asc">Price: Low to high</option>
          <option value="price-desc">Price: High to low</option>
        </Select>
      </div>
    </aside>
  );
}
