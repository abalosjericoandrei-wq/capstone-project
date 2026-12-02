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
  ORDER_VIEW_STATUSES,
  type OrderView,
} from "@/lib/order-queue";
import { OrderQueueViews } from "./OrderQueueViews";
import {
  ORDER_FILTER_STATUSES,
  type OrderFilters,
} from "@/lib/validations/order-filters";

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
  const availableStatuses = ORDER_VIEW_STATUSES[view].length
    ? ORDER_VIEW_STATUSES[view]
    : ORDER_FILTER_STATUSES;
  const showStatus = availableStatuses.length > 1;
  const [searchValue, setSearchValue] = useState(filters.q);
  const [statusValue, setStatusValue] = useState(filters.status);
  const [branchValue, setBranchValue] = useState(filters.branch);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const filterPanelId = useId();
  const activeFilterCount = [
    showStatus && statusValue,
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
    window.history.replaceState(
      null,
      "",
      buildOrdersHref({
        view: nextView,
        search,
        status,
        branchId,
        startDate: nextView === "today" ? undefined : startDate,
        endDate: nextView === "today" ? undefined : endDate,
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

  const applySelection = (
    status: string,
    branchId: string,
    nextView = view,
  ) => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    applyFilters(searchValue, status, branchId, nextView);
  };

  function clearFilters() {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    setStatusValue("");
    if (!branchLocked) setBranchValue("");
    window.history.replaceState(null, "", buildOrdersHref({ view, search: searchValue }));
  }

  return (
    <>
      <OrderQueueViews
        view={view}
        onChange={(nextView) => {
          if (nextView === view) return;
          setStatusValue("");
          applySelection("", branchValue, nextView);
        }}
      />
      <form
        onSubmit={(event) => event.preventDefault()}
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
              <span className="rounded-full bg-primary/10 px-1.5 text-xs text-primary" aria-label={`${activeFilterCount} active filters`}>
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>

        <div id={filterPanelId} hidden={!isFiltersOpen}>
          {isFiltersOpen && (
            <div className="grid min-w-0 gap-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4">
              {showStatus && (
                <Select
                  id="status"
                  name="status"
                  label="Status"
                  value={statusValue}
                  onValueChange={(value) => {
                    const nextStatus = value as OrderFilters["status"];
                    setStatusValue(nextStatus);
                    applySelection(nextStatus, branchValue);
                  }}
                >
                  <option value="">All statuses</option>
                  {availableStatuses.map((status) => (
                    <option key={status} value={status}>
                      {status
                        .replaceAll("_", " ")
                        .replace(/^\w/, (letter) => letter.toUpperCase())}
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

              {view !== "today" && (
                <>
                  <DatePicker
                    name="startDate"
                    label="From date"
                    value={filters.startDate ?? ""}
                    max={filters.endDate}
                    onChange={(value) => {
                      if (debounceTimer.current) clearTimeout(debounceTimer.current);
                      debounceTimer.current = null;
                      applyFilters(
                        searchValue,
                        statusValue,
                        branchValue,
                        view,
                        value,
                      );
                    }}
                  />
                  <DatePicker
                    name="endDate"
                    label="Through date"
                    value={filters.endDate ?? ""}
                    min={filters.startDate}
                    onChange={(value) => {
                      if (debounceTimer.current) clearTimeout(debounceTimer.current);
                      debounceTimer.current = null;
                      applyFilters(
                        searchValue,
                        statusValue,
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
                <div className="col-span-full flex justify-end">
                  <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={clearFilters}>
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
