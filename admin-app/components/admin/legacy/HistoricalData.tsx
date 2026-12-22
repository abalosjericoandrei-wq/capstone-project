'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { receiptUrl, uploadReceipt } from '@/data/legacy-receipt';
import { toast } from 'sonner';
import { legacyLedger } from '@/data/actions/legacy';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';
import { orderSalesReportQueryKey } from '@/data/commerce/order-sales-report-client';
import { formatReportDateTime } from '@/lib/reports/order-sales-format';
import { formatPhp } from '@/lib/commerce';
import { saleAmounts, type Entry, type Options } from '@/lib/validations/legacy';
import { EntryForm } from './EntryForm';

const initial = {branch:'',from:'',to:'',search:'',status:'',page:1};

export function HistoricalData({options}:{options:Options}) {
  const profile = useVerifiedAdminProfile();
  const router = useRouter();
  const cache = useQueryClient();
  const [kind,setKind] = useState<'order'|'service'>('order');
  const [filters,setFilters] = useState(initial);
  const [dialog,setDialog] = useState<'create'|'view'|'edit'>();
  const [selected,setSelected] = useState<Entry>();
  const ledger = useQuery({
    queryKey:['legacy',profile?.id,kind,filters],
    enabled:!!profile?.is_full_access,
    queryFn:()=>legacyLedger({...filters,kind}),
    retry:false,
  });
  if (!profile?.is_full_access) return null;
  const pages = Math.max(1,Math.ceil((ledger.data?.total ?? 0)/20));
  const filter = (key:string,value:string)=>setFilters({...filters,[key]:value,page:1});
  function close() {
    setDialog(undefined);
    setSelected(undefined);
  }
  function saved() {
    close();
    void cache.invalidateQueries({queryKey:['legacy']});
    void cache.invalidateQueries({queryKey:adminOrdersQueryKey});
    void cache.invalidateQueries({queryKey:['warranty-coverage']});
    void cache.invalidateQueries({queryKey:orderSalesReportQueryKey});
    void cache.invalidateQueries({queryKey:['admin-crm']});
    router.refresh();
  }

  return <div className="space-y-5">
    <AdminPageHeader eyebrow="Administration" title="Historical Data Entry"
      subtitle="Encode historical business transactions and service records from before the system implementation." />
    <div className="flex flex-wrap gap-2">
      {(['order','service'] as const).map(key=><Button type="button" key={key}
        variant={key===kind?undefined:'outline'} aria-pressed={key===kind}
        onClick={()=>{setKind(key);setFilters(initial);}}>
        {key==='order'?'Historical orders':'Historical service appointments'}
      </Button>)}
    </div>
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{options.cutoff
          ? 'Original dates must precede '+options.cutoff+' in Asia/Manila.' : 'Historical entry is disabled.'}</p>
        <Button disabled={!options.cutoff} onClick={()=>setDialog('create')}>
          {kind==='order'?'Enter order':'Enter appointment'}
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Input label="Search" placeholder="Reference, name, phone" maxLength={100} value={filters.search}
          onChange={e=>filter('search',e.target.value)} />
        <Input label="From" type="date" value={filters.from} onChange={e=>filter('from',e.target.value)} />
        <Input label="Through" type="date" min={filters.from} value={filters.to} onChange={e=>filter('to',e.target.value)} />
        <Select label="Branch" value={filters.branch} onValueChange={v=>filter('branch',v)}>
          <option value="">All branches</option>
          {options.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <Select label="Status" value={filters.status} onValueChange={v=>filter('status',v)}>
          <option value="">All statuses</option><option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>{kind==='service' && <option value="no_show">No show</option>}
        </Select>
      </div>
      {ledger.isPending && <p>Loading historical records?</p>}
      {ledger.isError && <Button variant="outline" onClick={()=>void ledger.refetch()}>Retry ledger</Button>}
      {ledger.data?.total===0 && <p>No matching records.</p>}
      <div className="divide-y">
        {ledger.data?.rows.map(entry=>{
          const d=entry.details;
          return <article key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div><strong>{d.reference} ? {d.name}</strong>
              <p className="text-muted-foreground">{d.date.replace('T',' ')} ? {options.branches.find(b=>b.id===d.branch)?.name}</p>
            </div>
            <span>{d.kind==='order'?formatPhp(saleAmounts(d.items).total):d.model} ? {d.status.replace('_',' ')}</span>
            <Button variant="outline" size="sm" onClick={()=>{setSelected(entry);setDialog('view');}}>View</Button>
          </article>;
        })}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={filters.page===1}
          onClick={()=>setFilters({...filters,page:filters.page-1})}>Previous</Button>
        Page {filters.page} of {pages}
        <Button size="sm" variant="outline" disabled={filters.page>=pages}
          onClick={()=>setFilters({...filters,page:filters.page+1})}>Next</Button>
      </div>
    </section>
    {dialog && <Modal open size="wide" title={dialog==='create'?'Historical '+kind:dialog==='edit'?'Correct historical details':'Historical record'} onClose={close}>
      {dialog==='view' && selected ? <>
        <RecordDetails entry={selected} options={options} />
        <Button disabled={!options.cutoff} onClick={()=>setDialog('edit')}>Edit details</Button>
      </> : <EntryForm options={options} kind={kind} edit={selected} close={close} saved={saved} />}
    </Modal>}
  </div>;
}

function RecordDetails({entry,options}:{entry:Entry;options:Options}) {
  const d=entry.details;
  const staffName=(id:string)=>options.staff.find(s=>s.id===id)?.name ?? id;
  const labels:Record<string,string>={date:'Original date',finished:'Completed',phone:'Contact',staff:d.kind==='order'?'Sales agent':'Technician',
    accountNo:'Home Credit account number',termsMonths:'Terms (months)',monthlyPayment:'Monthly payment (PHP)',
    paid:'Collection',paidDate:'Collection date',deposit:'Down payment',financeDate:'Financing date',outcome:'Payment status'};
  return <div className="mb-4 space-y-3 text-sm">
    <p className="text-muted-foreground">Encoded {formatReportDateTime(entry.encoded_at)} by {staffName(entry.encoded_by)}</p>
    {options.cutoff && <Input type="file" label="Attach supporting receipt (optional)"
      helperText="One permanent PDF or image up to 5 MB." accept="image/png,image/jpeg,image/webp,application/pdf"
      onChange={async event=>{
        const file=event.target.files?.[0];
        if (!file || !window.confirm('Attach this receipt permanently to '+d.reference+'?')) return;
        try {
          await uploadReceipt(entry.id,file);
          toast.success('Receipt attached.');
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Upload failed.');
        }
      }} />}
    <Button variant="outline" onClick={async()=>{
      try { window.location.assign(await receiptUrl(entry.id)); }
      catch { toast.error('No receipt available for this record.'); }
    }}>Download receipt</Button>
    <dl className="grid grid-cols-2 gap-2">
      {Object.entries(d).filter(([k,v])=>v && !['customer','offline','items','confirmed','kind'].includes(k)).map(([key,value])=>
        <div key={key} className="break-words">
          <dt className="capitalize text-muted-foreground">{labels[key] ?? key.replace(/([A-Z])/g,' $1')}</dt>
          <dd>{key==='staff'?staffName(String(value)):key==='branch'?options.branches.find(b=>b.id===value)?.name:String(value).replaceAll('_',' ')}</dd>
        </div>)}
    </dl>
    {d.kind==='order' && d.items.map(item=><div key={item.variant} className="rounded-lg border p-3">
      <strong>{options.variants.find(v=>v.id===item.variant)?.name}</strong>
      <p>{item.quantity} × ₱{item.price} · Discount ₱{item.discount} each · Unit cost {item.cost?'₱'+item.cost:'Unknown'}</p>
      {item.units?.map((u,i)=><p key={i} className="break-words">Unit {i+1} · Serial {u.serial || 'unknown'} · Motor {u.motor || 'unknown'} · Handover {u.handover || 'unknown'}</p>)}
      <p>{item.serial}</p>
    </div>)}
  </div>;
}
