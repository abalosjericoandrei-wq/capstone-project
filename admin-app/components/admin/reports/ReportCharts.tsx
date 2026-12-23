'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatPhp } from '@/lib/commerce';
import type { OrderSalesReportSummary } from '@/lib/validations/order-sales-report';

// Chrome can snapshot the page before ResizeObserver runs. Keep a sized,
// non-animated copy ready for both the print button and the browser shortcut.
function ChartFrame({ width, height, children }: {
  width: number;
  height: number;
  children: (printing: boolean, size: { width?: number; height?: number }) => ReactElement;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      // Printing or hiding the report collapses the screen frame.
      setSize(w > 0 && h > 0 ? { width: w, height: h } : null);
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={frame} className="h-full min-w-0 print:hidden">
        {size && children(false, size)}
      </div>
      <div className="hidden print:block" data-print-chart>
        {children(true, { width, height })}
      </div>
    </>
  );
}

const COLORS = ['#0f766e', '#ea580c', '#2563eb', '#9333ea', '#ca8a04'];

function formatBucket(bucket: string) {
  const date = new Date(`${bucket}+08:00`);
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    ...(bucket.includes('T00:00:00') ? {} : { hour: 'numeric' }),
  }).format(date);
}

function productTypeLabel(value: string) {
  return value === 'ebike' ? 'E-bikes' : value === 'part' ? 'Parts' : 'Accessories';
}

function formatAxisMoney(value: number) {
  const pesos = value / 100;
  return pesos >= 1000 ? `₱${Math.round(pesos / 1000)}k` : `₱${Math.round(pesos)}`;
}

function paymentLabel(method: string, provider: string | null) {
  if (method === 'online') {
    return provider === 'bank_transfer'
      ? 'Bank transfer'
      : `${provider === 'gcash' ? 'GCash' : 'Card'} online`;
  }
  if (method === 'home_credit') return 'Home Credit financing';
  if (method === 'other') return 'Other / unspecified';
  return 'Cash';
}

export function ReportCharts({ summary, onReady }: {
  summary: OrderSalesReportSummary;
  onReady: (ready: boolean) => void;
}) {
  useEffect(() => {
    onReady(true);
    return () => onReady(false);
  }, [onReady]);
  const categories = summary.categories.map((item) => ({
    ...item,
    label: productTypeLabel(item.product_type),
  }));
  const payments = summary.payment_breakdown.map((item) => ({
    ...item,
    label: `${item.is_downpayment ? 'Downpayment · ' : ''}${item.transaction_type === 'refund' ? 'Refund · ' : item.transaction_type === 'financing' ? 'Financed · ' : ''}${paymentLabel(item.payment_method, item.payment_provider)}`,
  }));

  return (
    <section data-report-charts className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <div data-report-chart-pair className="contents">
        <article className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="font-semibold">Sales trend</h2>
            <p className="text-sm text-muted-foreground">Completed orders, net of recorded refunds.</p>
          </div>
          {summary.sales_trend.length === 0 ? (
            <p className="grid h-64 place-items-center text-sm text-muted-foreground" data-chart-empty>No completed sales in this period.</p>
          ) : (
            <div className="h-64" role="img" aria-label="Sales trend chart">
              <ChartFrame width={375} height={160}>
                {(printing, size) => (
                  <LineChart {...size} data={summary.sales_trend} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="bucket" tickFormatter={formatBucket} minTickGap={24} tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={formatAxisMoney} tick={{ fontSize: 11 }} width={48} />
                    <Tooltip
                      labelFormatter={(label) => formatBucket(String(label))}
                      formatter={(value) => [formatPhp(Number(value ?? 0)), 'Net sales']}
                    />
                    <Line isAnimationActive={!printing} type="monotone" dataKey="amount_minor" name="Net sales" stroke="#0f766e" strokeWidth={3} dot={summary.sales_trend.length === 1} />
                  </LineChart>
                )}
              </ChartFrame>
            </div>
          )}
        </article>
        <article className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="font-semibold">Sales mix</h2>
            <p className="text-sm text-muted-foreground">Completed product revenue by recorded product type.</p>
          </div>
          {categories.length === 0 ? (
            <p className="grid h-64 place-items-center text-sm text-muted-foreground" data-chart-empty>No product sales in this period.</p>
          ) : (
            <div className="h-64" role="img" aria-label="Product revenue breakdown chart">
              <ChartFrame width={260} height={160}>
                {(printing, size) => (
                  <PieChart {...size}>
                    <Pie isAnimationActive={!printing} data={categories} dataKey="revenue_minor" nameKey="label" cy={printing ? "43%" : "50%"} innerRadius={printing ? "42%" : 55} outerRadius={printing ? "68%" : 88} paddingAngle={categories.length > 1 ? 3 : 0}>
                      {categories.map((entry, index) => (
                        <Cell key={entry.product_type} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatPhp(Number(value ?? 0))} />
                    <Legend verticalAlign="bottom" height={28} />
                  </PieChart>
                )}
              </ChartFrame>
            </div>
          )}
        </article>
      </div>
      <div data-report-chart-pair={payments.length <= 10 ? "compact" : undefined} className="contents">
        <article className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="font-semibold">Top e-bike models</h2>
            <p className="text-sm text-muted-foreground">Ranked by completed units sold.</p>
          </div>
          {summary.top_models.length === 0 ? (
            <p className="grid h-56 place-items-center text-sm text-muted-foreground" data-chart-empty>No e-bike sales in this period.</p>
          ) : (
            <div className="h-56" role="img" aria-label="Top e-bike model ranking chart">
              <ChartFrame width={340} height={144}>
                {(printing, size) => (
                  <BarChart {...size} data={summary.top_models} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="product_name"
                      width={110}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(value) => String(value).slice(0, 18)}
                    />
                    <Tooltip formatter={(value) => [Number(value ?? 0), 'Units']} />
                    <Bar isAnimationActive={!printing} dataKey="quantity" name="Units sold" fill="#ea580c" radius={[0, 5, 5, 0]} />
                  </BarChart>
                )}
              </ChartFrame>
            </div>
          )}
        </article>
        <article className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="font-semibold">Payments and financing</h2>
            <p className="text-sm text-muted-foreground">Recorded collections, refunds, and financed amounts for these orders.</p>
          </div>
          {payments.length === 0 ? (
            <p className="grid h-56 place-items-center text-sm text-muted-foreground" data-chart-empty>No payment events recorded for this period.</p>
          ) : (
            <ul className="divide-y divide-border" data-report-payments>
              {payments.map((payment) => (
                <li key={`${payment.transaction_type}-${payment.payment_method}-${payment.payment_provider}-${payment.is_downpayment}`} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0 truncate">{payment.label}</span>
                  <span className="shrink-0 font-medium">{formatPhp(payment.amount_minor)}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}
