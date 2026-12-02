'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import type { OrderBranchOption } from '@/data/commerce/admin-orders';
import { buildOrdersHref } from '@/lib/commerce';
import { getOrderView, ORDER_VIEW_STATUSES, type OrderView } from '@/lib/order-queue';
import { OrderQueueViews } from './OrderQueueViews';
import {
  ORDER_FILTER_STATUSES,
  type OrderFilters,
} from '@/lib/validations/order-filters';

const FILTER_DEBOUNCE_MS = 300;

export function OrdersFilters({
  branches,
  filters,
  branchLocked = false,
}: {
  branches: OrderBranchOption[];
  filters: OrderFilters;
  branchLocked?: boolean;
}) {
  const view = getOrderView(filters);
  const availableStatuses = ORDER_VIEW_STATUSES[view].length ? ORDER_VIEW_STATUSES[view] : ORDER_FILTER_STATUSES;
  const showStatus = availableStatuses.length > 1;
  const [searchValue, setSearchValue] = useState(filters.q);
  const [statusValue, setStatusValue] = useState(filters.status);
  const [branchValue, setBranchValue] = useState(filters.branch);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasFilters = Boolean(
    searchValue || statusValue || (!branchLocked && branchValue) || filters.startDate || filters.endDate,
  );

  useEffect(
    () => () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    },
    []
  );

  useEffect(() => {
    if (debounceTimer.current) return;
    setSearchValue(filters.q);
    setStatusValue(filters.status);
    setBranchValue(filters.branch);
  }, [filters]);

  const applyFilters = (
    search: string,
    status: string,
    branchId: string,
    nextView: OrderView,
    startDate = filters.startDate,
    endDate = filters.endDate,
  ) => {
    window.history.replaceState(null, '',
      buildOrdersHref({
        view: nextView,
        search,
        status,
        branchId,
        startDate: nextView === 'today' ? undefined : startDate,
        endDate: nextView === 'today' ? undefined : endDate,
      }),
    );
  };

  const scheduleSearch = (search: string) => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      applyFilters(search, statusValue, branchValue, view);
      debounceTimer.current = null;
    }, FILTER_DEBOUNCE_MS);
  };

  const applySelection = (status: string, branchId: string, nextView = view) => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    applyFilters(searchValue, status, branchId, nextView);
  };

  return (
    <>
      <OrderQueueViews
        view={view}
        onChange={(nextView) => {
          if (nextView === view) return;
          setStatusValue('');
          applySelection('', branchValue, nextView);
        }}
      />
      <form
        onSubmit={(event) => event.preventDefault()}
        className={showStatus
          ? "grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          : "grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]"}
      >
        <Input
          id="q"
          name="q"
          label="Search orders"
          type="search"
          value={searchValue}
          onChange={(event) => {
            const nextSearch = event.target.value;
            setSearchValue(nextSearch);
            scheduleSearch(nextSearch);
          }}
          placeholder="Order no., customer, or phone"
          maxLength={100}
          leadingIcon={<Search className="h-4 w-4" />}
        />

        {showStatus && (
          <Select
            id="status"
            name="status"
            label="Status"
            value={statusValue}
            onValueChange={(value) => {
              const nextStatus = value as OrderFilters['status'];
              setStatusValue(nextStatus);
              applySelection(nextStatus, branchValue);
            }}
          >
            <option value="">All statuses</option>
            {availableStatuses.map((status) => (
              <option key={status} value={status}>
                {status.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase())}
              </option>
            ))}
          </Select>
        )}

        <Select
          id="branch"
          name="branch"
          label="Branch"
          value={branchValue}
          disabled={branchLocked}
          onValueChange={(value) => {
            const nextBranch = value;
            setBranchValue(nextBranch);
            applySelection(statusValue, nextBranch);
          }}
        >
          {!branchLocked && <option value="">All branches</option>}
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>

        {view !== 'today' && (
          <div className="grid min-w-0 gap-3 sm:col-span-2 sm:grid-cols-2">
            <Input
              id="orders-start-date"
              label="From date"
              type="date"
              value={filters.startDate ?? ''}
              max={filters.endDate}
              onChange={(event) => {
                if (debounceTimer.current) clearTimeout(debounceTimer.current);
                debounceTimer.current = null;
                applyFilters(searchValue, statusValue, branchValue, view, event.target.value);
              }}
            />
            <Input
              id="orders-end-date"
              label="Through date"
              type="date"
              value={filters.endDate ?? ''}
              min={filters.startDate}
              onChange={(event) => {
                if (debounceTimer.current) clearTimeout(debounceTimer.current);
                debounceTimer.current = null;
                applyFilters(searchValue, statusValue, branchValue, view, filters.startDate, event.target.value);
              }}
            />
          </div>
        )}

        {hasFilters ? (
          <div className="space-y-2">
            <span
              aria-hidden="true"
              className="hidden text-sm font-medium sm:block sm:invisible"
            >
              Clear
            </span>
            <Link prefetch={false}
              href={buildOrdersHref({ view })}
              onNavigate={(event) => {
                event.preventDefault();
                window.history.replaceState(null, '', buildOrdersHref({ view }));
                if (debounceTimer.current) {
                  clearTimeout(debounceTimer.current);
                  debounceTimer.current = null;
                }
                setSearchValue('');
                setStatusValue('');
                if (!branchLocked) setBranchValue('');
              }}
              className="flex h-11 w-full items-center justify-center rounded-md border border-input px-5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground lg:w-auto"
            >
              Clear
            </Link>
          </div>
        ) : null}
      </form>
    </>
  );
}
