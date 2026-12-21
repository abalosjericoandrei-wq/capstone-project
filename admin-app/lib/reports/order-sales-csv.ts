import type { OrderSalesReportExport } from '@/lib/validations/order-sales-report';

function csvCell(value: string | number) {
  const text = String(value);
  const safe = typeof value === 'string' && /^[\u0000-\u0020]*[=+\-@]/.test(text)
    ? `'${text}`
    : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function phpCsvValue(amountMinor: number) {
  return Number((amountMinor / 100).toFixed(2));
}

export function formatOrderSalesCsv(data: OrderSalesReportExport) {
  const dateFormatter = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
  const rows = [
    ['Sale / order date and time (Asia/Manila)', 'Receipt / invoice', 'Customer', 'Branch', 'Sales agent', 'Model / serial details', 'Checkout method', 'Provider', 'Total PHP', 'Amount paid PHP', 'Balance due PHP', 'Status', 'Incomplete cost data'],
    ...data.rows.map((row) => [
      dateFormatter.format(new Date(row.completed_at ?? row.created_at)),
      row.invoice_no || row.order_number,
      row.customer_name,
      row.branch_name,
      row.sales_agent_name,
      row.items,
      row.payment_method,
      row.payment_provider ?? '',
      phpCsvValue(row.total_minor),
      phpCsvValue(row.amount_paid_minor),
      phpCsvValue(row.balance_due_minor),
      row.status,
      row.incomplete_cost ? 'Yes' : '',
    ]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  return `\uFEFF${csv}`;
}
