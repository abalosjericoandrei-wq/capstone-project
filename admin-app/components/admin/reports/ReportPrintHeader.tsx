"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { formatReportDateTime, orderStatusLabel } from "@/lib/reports/order-sales-format";
import type { OrderSalesReportFilters, OrderSalesReportOptions } from "@/lib/validations/order-sales-report";

const dateFormat = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

function formatRange({ startDate, endDate }: { startDate: string; endDate: string }) {
  const start = dateFormat.format(new Date(`${startDate}T00:00:00+08:00`));
  if (startDate === endDate) return start;
  return `${start} to ${dateFormat.format(new Date(`${endDate}T00:00:00+08:00`))}`;
}

export function ReportPrintHeader({ logoUrl, filters, comparison, options }: {
  logoUrl: string | null;
  filters: OrderSalesReportFilters;
  comparison: { startDate: string; endDate: string };
  options: OrderSalesReportOptions | undefined;
}) {
  const generated = useRef<HTMLTimeElement>(null);
  useEffect(() => {
    function updateGeneratedTime() {
      if (!generated.current) return;
      const timestamp = new Date().toISOString();
      generated.current.dateTime = timestamp;
      generated.current.textContent = formatReportDateTime(timestamp) + " (Manila)";
    }
    updateGeneratedTime();
    window.addEventListener("beforeprint", updateGeneratedTime);
    return () => window.removeEventListener("beforeprint", updateGeneratedTime);
  }, []);

  const branch = filters.branchId
    ? options?.branches.find(({ id }) => id === filters.branchId)?.name ?? "Selected branch"
    : "All accessible branches";
  const agent = filters.agentId
    ? options?.agents.find(({ id }) => id === filters.agentId)?.name ?? "Selected agent"
    : "All agents";

  return (
    <header className="hidden print:block" data-report-print-header>
      <div data-report-brand>
        {logoUrl && <Image src={logoUrl} alt="" width={48} height={48} loading="eager" unoptimized />}
        <div>
          <p>Noel &amp; Jane E-bike Trading</p>
          <h1>Sales Report</h1>
        </div>
      </div>
      <dl>
        <div><dt>Reporting period</dt><dd>{formatRange(filters)}</dd></div>
        <div><dt>Comparison period</dt><dd>{formatRange(comparison)}</dd></div>
        <div><dt>Branch</dt><dd>{branch}</dd></div>
        <div><dt>Sales agent</dt><dd>{agent}</dd></div>
        <div><dt>Order status</dt><dd>{filters.status ? orderStatusLabel(filters.status) : "All statuses"}</dd></div>
        {filters.search && <div><dt>Ledger search</dt><dd>{filters.search}</dd></div>}
        <div><dt>Generated</dt><dd><time ref={generated} /></dd></div>
      </dl>
    </header>
  );
}
