"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
  headerAction,
  counts,
  filters,
  branchLocked = false,
}: {
  branches: OrderBranchOption[];
  headerAction?: ReactNode;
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
    <>
      <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="order-2 min-w-0 xl:order-1 xl:flex-1">
          <OrderQueueViews
            view={view}
            counts={counts}
            onChange={(nextView) => applySelection(branchValue, nextView)}
          />
        </div>
        <div className="order-1 inline-flex max-w-full items-center gap-2 self-end xl:order-2 xl:shrink-0 xl:self-auto">
          <Select
            id="branch"
            name="branch"
            aria-label="Branch"
            value={branchValue}
            className="h-10 py-0"
            containerClassName="w-36 sm:w-48"
            disabled={branchLocked}
            onValueChange={(value) => {
              setBranchValue(value);
              applySelection(value);
            }}
          >
            {!branchLocked && <option value="">All branches</option>}
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
          {headerAction}
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          applySelection(branchValue);
        }}
        className="space-y-3 rounded-xl border bg-card p-3 sm:p-4"
      >
        <div className="flex items-center gap-3">
          <Input
            id="q"
            name="q"
            aria-label="Search orders"
            containerClassName="flex-1"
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
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 gap-2 px-3"
            aria-expanded={isFiltersOpen}
            aria-controls={filterPanelId}
            onClick={() => setIsFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            Filters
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
            <div className="grid min-w-0 gap-3 border-t pt-3 sm:grid-cols-3 ">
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
                <div className=" flex items-center sm:mt-6 ">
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
    </>
  );
}
