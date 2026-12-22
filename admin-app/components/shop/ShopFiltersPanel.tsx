'use client';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Search } from 'lucide-react';
import { Select } from '@/components/ui/Select';

export function ShopFiltersPanel({
  idPrefix,
  branch,
  branches,
  onBranchChange,
  search,
  onSearchChange,
  onClear,
  inStockOnly,
  onInStockChange,
}: {
  idPrefix: string;
  branch: string;
  branches: { id: string; name: string }[];
  onBranchChange: (value: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  onClear: () => void;
  inStockOnly: boolean;
  onInStockChange: (value: boolean) => void;
}) {
  const desktop = idPrefix === 'shop-desktop';
  return (
    <div className={desktop ? 'sticky top-28 hidden rounded-xl border bg-card p-4 lg:block' : undefined}>
      {desktop && (
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <h2 className="font-semibold">Filters</h2>
          <Button type="button" variant="link" size="none" className="text-xs text-muted-foreground" onClick={onClear}>
            Clear filters
          </Button>
        </div>
      )}
      <div className="space-y-4">
        <Input id={`${idPrefix}-search`} type="search" label="Search" value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Name or description" leadingIcon={<Search className="size-4" />} />
        <Select id={`${idPrefix}-branch`} label="Branch" value={branch}
          onValueChange={onBranchChange} className="min-h-11">
          <option value="all">All Branches</option>
          {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </Select>
        <label className="flex cursor-pointer items-center gap-2 border-t pt-4 text-sm font-medium">
          <input type="checkbox" checked={inStockOnly} className="size-4 accent-primary"
            onChange={(event) => onInStockChange(event.target.checked)} />
          In stock only
        </label>
      </div>
    </div>
  );
}

export function CategoryOptions({
  label,
  options,
  selected,
  onSelect,
  tabs = false,
}: {
  label: string;
  options: [string | null, string][];
  selected: string | null;
  onSelect: (id: string | null) => void;
  tabs?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex max-w-full overflow-x-auto overscroll-x-contain ${tabs ? "gap-6 border-b" : "gap-2 py-1"}`}
    >
      {options.map(([id, name]) => (
        <Button
          key={id ?? "all"}
          type="button"
          size="none"
          variant={tabs ? null : selected === id ? "default" : "outline"}
          aria-pressed={selected === id}
          className={tabs
            ? "shrink-0 rounded-none border-b-2 border-transparent px-1 py-3 text-muted-foreground hover:text-foreground focus-visible:ring-inset aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary"
            : "shrink-0 rounded-full px-3 py-1.5 text-xs focus-visible:ring-inset"}
          onClick={() => onSelect(id)}
        >
          {name}
        </Button>
      ))}
    </div>
  );
}
