import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/Button";

export function TableAction(props: ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="ghost" size="sm"
      className="h-9 rounded-md px-3 text-sm font-medium whitespace-nowrap text-primary hover:bg-accent disabled:opacity-40"
      {...props} />
  );
}

export function TableMessage({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">{children}</p>;
}

export function AdminTable({ label, columns, children, mobile, loading, empty }: {
  label: string;
  columns: string[];
  children: ReactNode;
  mobile?: ReactNode;
  loading?: boolean;
  empty?: string;
}) {
  if (loading) return <TableMessage>Loading {label.toLowerCase()}…</TableMessage>;
  if (empty) return <TableMessage>{empty}</TableMessage>;
  return (
    <>
      <div className={`${mobile ? "hidden lg:block" : ""} min-w-0 lg:overflow-hidden lg:rounded-xl lg:border lg:bg-card`}>
        <div className="lg:overflow-x-auto">
          <table className="block w-full text-left text-sm lg:table">
            <caption className="sr-only">{label}</caption>
            <thead className="hidden border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground lg:table-header-group">
              <tr>
                {columns.map(column => (
                  <th key={column} scope="col" className={`px-5 py-3.5 ${column === "Actions" || column === "Total" ? "text-right" : ""}`}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block max-lg:space-y-3 lg:table-row-group lg:divide-y">{children}</tbody>
          </table>
        </div>
      </div>
      {mobile}
    </>
  );
}

export function AdminTableRow({ children, ...props }: ComponentProps<"tr">) {
  return (
    <tr {...props} className={`${props.onClick ? "cursor-pointer" : ""} grid grid-cols-2 items-center gap-3 max-lg:rounded-xl max-lg:border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-3 lg:table-row lg:p-0 lg:[&>*]:px-5 lg:[&>*]:py-3.5 max-lg:[&>*]:wrap-anywhere`}>
      {children}
    </tr>
  );
}
