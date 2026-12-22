'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { historicalContacts } from '@/data/actions/legacy';
import { Button } from '@/components/ui/Button';
import { formatReportDateTime } from '@/lib/reports/order-sales-format';

export function HistoricalContacts({search,userId}:{search:string;userId:string}) {
  const [open,setOpen] = useState(false);
  const [page,setPage] = useState(1);
  const result = useQuery({
    queryKey:['admin-crm',userId,'historical',search,page],
    queryFn:()=>historicalContacts(search,page),
    enabled:open,
    retry:false,
  });
  return (
    <details className="rounded-xl border bg-card p-4" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Historical customers without accounts</summary>
      {result.isFetching && <p>Loading customers…</p>}
      {result.isError && <Button variant="outline" onClick={()=>void result.refetch()}>Retry</Button>}
      {result.data?.length===0 && <p>No matching historical customers.</p>}
      {result.data?.slice(0,20).map(({id,history})=>(
        <details key={id} className="mt-3 border-t pt-3 text-sm">
          <summary className="cursor-pointer">{history[0].name} · {history[0].phone}</summary>
          {history.map(row=>(
            <p key={row.kind+row.reference} className="mt-2 break-words">
              {formatReportDateTime(row.date)} · {row.branch} · {row.kind} {row.reference} · {row.status.replace('_',' ')}
              {row.units.map(unit=><span key={unit.serial} className="block text-muted-foreground">
                {unit.model} · Serial {unit.serial} · Motor {unit.motor}
              </span>)}
            </p>
          ))}
        </details>
      ))}
      {(page>1 || (result.data?.length ?? 0)>20) && (
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button>
          Page {page}
          <Button size="sm" disabled={(result.data?.length ?? 0)<=20} onClick={()=>setPage(page+1)}>Next</Button>
        </div>
      )}
    </details>
  );
}
