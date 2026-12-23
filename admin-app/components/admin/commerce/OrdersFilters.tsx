"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { OrderBranchOption } from "@/data/commerce/admin-orders";
import { buildOrdersHref } from "@/lib/commerce";
import {
  getOrderView,
  type OrderCounts,
  type OrderView,
} from "@/lib/order-queue";
import { OrderQueueViews } from "./OrderQueueViews";
import type { OrderFilters } from "@/lib/validations/order-filters";

const FILTER_DEBOUNCE_MS = 300;

export function OrdersFilters({
  branches,
  counts,
  filters,
  branchLocked = false,
}: {
  branches: OrderBranchOption[];
  counts?: OrderCounts;
  filters: OrderFilters;
  branchLocked?: boolean;
}) {
  const view = getOrderView(filters);
  const [searchValue, setSearchValue] = useState(filters.q);
  const [branchValue, setBranchValue] = useState(filters.branch);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const filterPanelId = useId();
  const activeFilterCount = [
    !branchLocked && branchValue,
    view !== "today" && filters.startDate,
    view !== "today" && filters.endDate,
  ].filter(Boolean).length;

  useEffect(
    () => () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (debounceTimer.current) return;
    setSearchValue(filters.q);
    setBranchValue(filters.branch);
  }, [filters]);

  const applyFilters = (
    search: string,
    branchId: string,
    nextView: OrderView,
    startDate = filters.startDate,
    endDate = filters.endDate,
  ) => {
    window.history.replaceState(
      null,
      "",
      buildOrdersHref({
        view: nextView,
        search,
        branchId,
        startDate: nextView === "today" ? undefined : startDate,
        endDate: nextView === "today" ? undefined : endDate,
      }),
    );
  };

  const scheduleSearch = (search: string) => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      applyFilters(search, branchValue, view);
      debounceTimer.current = null;
    }, FILTER_DEBOUNCE_MS);
  };

  const applySelection = (branchId: string, nextView = view) => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    applyFilters(searchValue, branchId, nextView);
  };

  function clearFilters() {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    if (!branchLocked) setBranchValue("");
    window.history.replaceState(
      null,
      "",
      buildOrdersHref({ view, search: searchValue }),
    );
  }

  return (
    <form
      data-order-filters
      aria-label="Order filters"
      onSubmit={(event) => {
        event.preventDefault();
        applySelection(branchValue);
      }}
      className="@container space-y-3 rounded-xl border bg-card p-3"
    >
      <OrderQueueViews view={view} counts={counts}
        onChange={(nextView) => applySelection(branchValue, nextView)} />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="q"
          name="q"
          aria-label="Search orders"
          containerClassName="min-w-0 basis-full @min-[36rem]:flex-1"
          type="search"
          value={searchValue}
          onChange={(event) => {
            const nextSearch = event.target.value;
            setSearchValue(nextSearch);
            scheduleSearch(nextSearch);
          }}
          placeholder="Order no., customer, or phone"
          maxLength={100}
          leadingIcon={<Search className="size-4" />}
        />
        <Select
          id="branch"
          name="branch"
          aria-label="Branch"
          value={branchValue}
          className="min-h-11"
          containerClassName="min-w-0 flex-1 @min-[36rem]:w-44 @min-[36rem]:flex-none"
          disabled={branchLocked}
          onValueChange={(value) => {
            setBranchValue(value);
            applySelection(value);
          }}
        >
          {!branchLocked && <option value="">All branches</option>}
          {branchLocked && !branches.some(branch => branch.id === branchValue) && <option value={branchValue}>Assigned branch</option>}
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0 gap-2 px-3"
          aria-expanded={isFiltersOpen}
          aria-controls={filterPanelId}
          onClick={() => setIsFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          <span><span className="hidden @min-[44rem]:inline">Advanced </span>Filters</span>
          {activeFilterCount > 0 && (
            <span
              className="rounded-full bg-primary/10 px-1.5 text-xs text-primary"
              aria-label={`${activeFilterCount} active filters`}
            >
              {activeFilterCount}
            </span>
          )}
        </Button>
      </div>

      <div id={filterPanelId} hidden={!isFiltersOpen}>
        {isFiltersOpen && (
          <div className="grid min-w-0 gap-3 border-t pt-3 @min-[36rem]:grid-cols-3">
            {view !== "today" && (
              <>
                <DatePicker
                  name="startDate"
                  label="From date"
                  value={filters.startDate ?? ""}
                  max={filters.endDate}
                  onChange={(value) => {
                    if (debounceTimer.current)
                      clearTimeout(debounceTimer.current);
                    debounceTimer.current = null;
                    applyFilters(searchValue, branchValue, view, value);
                  }}
                />
                <DatePicker
                  name="endDate"
                  label="Through date"
                  value={filters.endDate ?? ""}
                  min={filters.startDate}
                  onChange={(value) => {
                    if (debounceTimer.current)
                      clearTimeout(debounceTimer.current);
                    debounceTimer.current = null;
                    applyFilters(
                      searchValue,
                      branchValue,
                      view,
                      filters.startDate,
                      value,
                    );
                  }}
                />
              </>
            )}

            {activeFilterCount > 0 && (
              <div className=" flex items-center @min-[36rem]:mt-6 ">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={clearFilters}
                >
                  Clear filters
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
