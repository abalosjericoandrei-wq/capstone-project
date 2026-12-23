import type { ReactNode } from 'react';
import { AdminTable, AdminTableRow } from '../AdminTable';

type Result = {
  id: string;
  heading: ReactNode;
  status: ReactNode;
  fields: ReactNode;
  cells: ReactNode;
  action?: ReactNode;
};

export function ProductResults({ label, columns, loading, empty, rows }: {
  label: string;
  columns: string[];
  loading: boolean;
  empty?: string;
  rows: Result[];
}) {
  return (
    <div className="@container min-w-0">
      {!loading && !empty && (
        <ul aria-label={label} className="space-y-3 xl:@min-[60rem]:hidden">
          {rows.map(row => (
            <li key={row.id} className="space-y-3 rounded-xl border bg-card p-3 text-sm wrap-break-word @min-[40rem]:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-[9.5rem] flex-1">{row.heading}</div>
                {row.status && <div className="ml-auto max-w-full shrink-0 text-right">{row.status}</div>}
              </div>
              <dl className="grid gap-x-4 gap-y-2 @min-[20rem]:grid-cols-2 @min-[40rem]:grid-cols-3 [&_dt]:text-xs [&_dt]:text-muted-foreground">
                {row.fields}
              </dl>
              {row.action && <div className="flex justify-end border-t pt-2">{row.action}</div>}
            </li>
          ))}
        </ul>
      )}
      <div className={loading || empty ? undefined : 'hidden xl:@min-[60rem]:block [&_tr>*]:px-3'}>
        <AdminTable label={label} columns={columns} loading={loading} empty={empty}>
          {rows.map(row => (
            <AdminTableRow key={row.id}>
              {row.cells}
              <td>{row.status}</td>
              {row.action && <td className="text-right">{row.action}</td>}
            </AdminTableRow>
          ))}
        </AdminTable>
      </div>
    </div>
  );
}
