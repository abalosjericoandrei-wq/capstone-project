"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { getOrderSalesReportExportAction } from "@/data/actions/order-sales-report";
import {
  OrderSalesReportQueryError,
  useInvalidateOrderSalesReportQuery,
  useOrderSalesReportOptionsQuery,
  useOrderSalesReportQuery,
} from "@/data/commerce/order-sales-report-client";
import dynamic from "next/dynamic";
import { ReportFilters } from "@/components/admin/reports/ReportFilters";
import { ReportPrintHeader } from "@/components/admin/reports/ReportPrintHeader";
import { ReportLedger } from "@/components/admin/reports/ReportLedger";
import { ReportSummary } from "@/components/admin/reports/ReportSummary";
import {
  getOrderSalesPresetRange,
  type OrderSalesDatePreset,
} from "@/lib/reports/order-sales-dates";
import { formatOrderSalesCsv } from "@/lib/reports/order-sales-csv";
import type { OrderSalesReportFilters } from "@/lib/validations/order-sales-report";

const ReportCharts = dynamic(
  () => import("./ReportCharts").then((module) => module.ReportCharts),
  {
    loading: () => (
      <div
        role="status"
        aria-label="Loading report charts"
        className="h-64 animate-pulse rounded-xl border bg-muted"
      />
    ),
  },
);

export function OrderSalesReport({
  userId,
  canManage,
  initialBranchId = null,
  logoUrl,
}: {
  userId: string;
  canManage: boolean;
  initialBranchId?: string | null;
  logoUrl: string | null;
}) {
  const [range, setRange] = useState(() => getOrderSalesPresetRange("today"));
  const [compareMode, setCompareMode] =
    useState<OrderSalesReportFilters["compareMode"]>("previous_period");
  const [branchId, setBranchId] = useState<string | null>(initialBranchId);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [status, setStatus] = useState<OrderSalesReportFilters["status"]>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<25 | 50 | 100>(25);
  const [exporting, setExporting] = useState(false);
  const [chartsReady, setChartsReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filters = useMemo<OrderSalesReportFilters>(
    () => ({
      ...range,
      compareMode,
      branchId,
      agentId,
      status,
      search,
      page,
      pageSize,
    }),
    [range, compareMode, branchId, agentId, status, search, page, pageSize],
  );

  const invalidateReport = useInvalidateOrderSalesReportQuery();
  const optionsQuery = useOrderSalesReportOptionsQuery(userId);
  const reportQuery = useOrderSalesReportQuery(userId, filters);

  const setPreset = (preset: OrderSalesDatePreset) => {
    setRange(getOrderSalesPresetRange(preset));
    setPage(1);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const result = await getOrderSalesReportExportAction(filters);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const file = new Blob([formatOrderSalesCsv(result.data)], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.data.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (result.data.truncated) {
        toast.warning(
          `Exported ${result.data.rows.length.toLocaleString()} of ${result.data.total.toLocaleString()} orders. Narrow the date range for a complete export.`,
        );
      } else {
        toast.success(
          `${result.data.rows.length.toLocaleString()} orders exported.`,
        );
      }
    } catch (error) {
      console.error("Could not export the order sales report.", error);
      toast.error("The sales report could not be exported.");
    } finally {
      setExporting(false);
    }
  };

  if (!reportQuery.data && reportQuery.isPending) {
    return (
      <div className="space-y-5" aria-label="Loading sales report">
        <div className="h-20 p-4 flex items-center justify-between animate-pulse rounded-xl border border-border bg-card">
          <div className="space-y-2">
            <div className="h-4 w-32 rounded bg-muted" />
            <div className="h-4 w-20 rounded bg-muted" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-6 w-22 rounded bg-muted" />
            <div className="h-10 w-10 rounded-md bg-muted" />
            <div className="h-10 w-10 rounded-md bg-muted" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              className="h-32 space-y-3 p-4  bg-card animate-pulse rounded-xl border border-border"
            >
              <div className="h-4 w-24 rounded bg-muted" />
              <div className="h-8 w-32 rounded bg-muted" />
              <div className="h-6 w-42 rounded-md bg-muted" />
            </div>
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="h-72 p-4 bg-card animate-pulse rounded-xl border border-border">
            <div className="h-4 w-32 rounded bg-muted" />
            <div className="mt-4 h-55 w-full rounded bg-muted" />
          </div>
          <div className="h-72 p-4 bg-card animate-pulse rounded-xl border border-border">
            <div className="h-4 w-32 rounded bg-muted" />
            <div className="mt-4 h-55 w-full rounded bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (!reportQuery.data) {
    return (
      <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <p className="text-sm text-destructive" role="alert">
          {reportQuery.error instanceof OrderSalesReportQueryError
            ? reportQuery.error.message
            : "The sales report could not be loaded."}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void reportQuery.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div data-sales-report className="space-y-5" aria-busy={reportQuery.isFetching}>
      <ReportPrintHeader
        logoUrl={logoUrl}
        filters={reportQuery.data.filters}
        comparison={reportQuery.data.comparison}
        options={optionsQuery.data}
      />
      {reportQuery.isError && (
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          The report could not be refreshed. Showing the last loaded data.
        </p>
      )}
      <ReportFilters
        {...range}
        compareMode={compareMode}
        branchId={branchId}
        agentId={agentId}
        status={status}
        onStatus={(value) => {
          setStatus(value);
          setPage(1);
        }}
        options={optionsQuery.data}
        exporting={exporting}
        onPreset={setPreset}
        onStartDate={(startDate) => {
          setRange((current) => ({ ...current, startDate }));
          setPage(1);
        }}
        onEndDate={(endDate) => {
          setRange((current) => ({ ...current, endDate }));
          setPage(1);
        }}
        onCompareMode={(mode) => {
          setCompareMode(mode);
          setPage(1);
        }}
        onBranch={(id) => {
          setBranchId(id);
          setPage(1);
        }}
        onAgent={(id) => {
          setAgentId(id);
          setPage(1);
        }}
        onExport={() => {
          void exportCsv();
        }}
        printDisabled={reportQuery.isFetching || reportQuery.isPlaceholderData || searchInput.trim() !== search || !chartsReady}
        onPrint={() => window.print()}
      />
      {reportQuery.isFetching && (
        <p className="text-sm text-muted-foreground print:hidden" role="status">
          Updating report…
        </p>
      )}
      {optionsQuery.isError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm print:hidden">
          <p className="text-destructive" role="alert">
            Branch and agent filters could not be loaded.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void optionsQuery.refetch();
            }}
          >
            Retry filters
          </Button>
        </div>
      )}
      <p className="text-xs leading-5 text-muted-foreground" data-report-methodology>
        Sales use completion date; other orders use the date they were placed.
        Collections, down payments, and refunds use their transaction dates.
        Gross profit is shown only when every completed item has a recorded
        sale-time cost and there are no refunds. Financing remains receivable
        until settlement is recorded.
      </p>
      <ReportSummary summary={reportQuery.data.summary} />
      <ReportCharts summary={reportQuery.data.summary} onReady={setChartsReady} />
      <ReportLedger
        ledger={reportQuery.data.ledger}
        printPage={reportQuery.data.filters.page}
        printPageSize={reportQuery.data.filters.pageSize}
        page={page}
        pageSize={pageSize}
        search={searchInput}
        canManage={canManage}
        onPage={setPage}
        onPageSize={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onSearch={setSearchInput}
        onLedgerChanged={invalidateReport}
      />
    </div>
  );
}
