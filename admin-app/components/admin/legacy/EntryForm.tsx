'use client';

import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/Textarea';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { saveLegacy } from '@/data/actions/legacy';
import { legacyInput, type Entry, type Options, type Line } from '@/lib/validations/legacy';
import { addCalendarDays } from '@/lib/reports/order-sales-dates';
import { UnitFields, identification } from './UnitFields';
import { TransactionFields, emptyLine } from './TransactionFields';

export function EntryForm({ options, kind, edit, close, saved }: {
  options: Options;
  kind: 'order' | 'service';
  edit?: Entry;
  close: () => void;
  saved: () => void;
}) {
  const original = edit?.details;
  const [values, setValues] = useState<Record<string,string>>({
    name: original?.name ?? '', phone: original?.phone ?? '', address: original?.address ?? '',
    notes: original?.notes ?? '', branch: original?.branch ?? '', customer:'', offline:'', staff:'',
    mode:original?.mode ?? '',barangay:'',city:'',province:'',
    date:'',finished:'',reference:'',status:'completed',method:'',provider:'',
    accountNo:'',termsMonths:'',monthlyPayment:'',
    paid:'',paidDate:'',deposit:'0',depositMethod:'',depositDate:'',financeDate:'',
    make:'',model:'',serial:'',issue:'',serviceType:'',diagnosis:'',work:'',parts:'',
    labor:'',partsCost:'',outcome:'',
  });
  const prior = original?.kind==='order' ? original : undefined;
  const [items,setItems] = useState<Line[]>(prior?.items ?? [emptyLine]);
  const [certificate,setCertificate] = useState(prior?.certificate ?? '');
  const [receipt,setReceipt] = useState(prior ? Boolean(prior.receipt) : true);
  const [selected,setSelected] = useState('');
  const [busy,setBusy] = useState(false);
  const pending = useRef(false);
  const [error,setError] = useState('');
  const service = kind==='service';
  const completedSale = !service && (prior?.status ?? values.status)==='completed';
  const hasBike = completedSale && items.some(line=>options.variants.some(v=>v.id===line.variant && v.ebike));
  const NoteField = service ? Input : Textarea;
  const max = addCalendarDays(options.cutoff!, -1)+'T23:59';
  function set(key:string,value:string) {
    const next = {...values,[key]:value};
    if (key==='mode') { next.barangay=''; next.city=''; next.province=''; }
    if (key==='branch') next.staff='';
    if (key==='status') { next.finished=''; next.deposit='0'; next.paid=''; next.paidDate=''; next.depositDate=''; next.financeDate=''; }
    if (key==='method') {
      next.accountNo='';
      next.termsMonths='';
      next.monthlyPayment='';
      next.provider='';
      next.deposit='0';
      next.depositDate='';
      next.depositMethod='';
      next.financeDate='';
    }
    if (key==='paid' && !Number(value)) next.paidDate='';
    if (key==='deposit' && !Number(value)) next.depositDate='';
    setValues(next);
  }

  async function submit(event:FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const documents = hasBike && certificate.trim() && certificate.trim() !== prior?.certificate
      ? {certificate,expectedCertificate:prior?.certificate} : {};
    const sale = {receipt,...documents,items:items.map(line=>options.variants.find(v=>v.id===line.variant)?.ebike
      ? {...line,units:identification(line)} : line)};
    const input = legacyInput.safeParse(edit
      ? {...values,...(prior?.status==='completed'?sale:{}),id:edit.id,revision:edit.revision,confirmed:'yes'}
      : {...values,kind,...sale,confirmed:'yes'});
    if (!input.success) {
      const issue = input.error.issues[0];
      setError(issue.path.length ? 'Check the field '+issue.path.join(' / ') : issue.message);
      return;
    }
    if (!edit && ['date','finished','paidDate','depositDate','financeDate'].some(key =>
      values[key] && (values[key]>max || Date.parse(values[key]+':00+08:00')>Date.now()))) {
      setError('Dates must be in the past and before the cutoff.');
      return;
    }
    if (!window.confirm(edit ? 'Save this audited correction?' :
      'Save historical record '+values.reference+'? Verify original dates and amounts before saving.')) return;
    pending.current=true;
    setBusy(true);
    setError('');
    try {
      const message = await saveLegacy(input.data);
      if (message) setError(message);
      else {
        toast.success(edit ? 'Correction saved.' : 'Historical record saved.');
        saved();
      }
    } catch {
      setError('Could not confirm the save. Check the ledger before retrying.');
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {!service && <h3 className="font-semibold sm:col-span-2">Order information</h3>}
        {!edit && <>
          {!completedSale && <Input label="Original receipt or reference" required maxLength={80} value={values.reference}
            onChange={e=>set('reference',e.target.value)} />}
          <Select label="Branch" value={values.branch} onValueChange={v=>set('branch',v)}>
            <option value="">Choose branch</option>
            {options.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
          <Select label={service?'Technician':'Sales agent'} value={values.staff} onValueChange={v=>set('staff',v)}>
            <option value="">Unassigned</option>
            {options.staff.filter(s=>service ? s.technician && (s.onCall || s.branch===values.branch) : !s.branch || s.branch===values.branch)
              .map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select label="Status" value={values.status} onValueChange={v=>set('status',v)}>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            {service && <option value="no_show">No show</option>}
          </Select>
          <Input label={service?'Appointment time (Manila)':'Order time (Manila)'} required type="datetime-local"
            max={max} value={values.date} onChange={e=>set('date',e.target.value)} />
          {values.status==='completed' && <Input label="Completed (Manila)" required type="datetime-local"
            min={values.date} max={max} value={values.finished} onChange={e=>set('finished',e.target.value)} />}
          <Select label={service?'Service location':'Fulfillment'} value={values.mode} onValueChange={v=>set('mode',v)}>
            <option value="">Choose location</option>
            {service ? <>
              <option value="branch_visit">Branch visit</option><option value="home_service">Home service</option>
            </> : <>
              <option value="pickup">Pickup</option><option value="delivery">Delivery</option>
            </>}
          </Select>
        </>}
        {!service && <h3 className="font-semibold sm:col-span-2">Customer information</h3>}
        {!edit && <>
          <Select label="Customer" containerClassName="sm:col-span-2" value={selected} onValueChange={v=>{
            setSelected(v);
            const c = v ? options.customers[Number(v)] : undefined;
            setValues({...values,customer:c?.id ?? '',offline:c?.offline ?? '',name:c?.name ?? '',phone:c?.phone ?? '',address:c?.address ?? ''});
          }}>
            <option value="">New historical customer</option>
            {options.customers.map((c,i)=><option key={i} value={String(i)}>{c.name} {c.phone} {c.id?'':'(historical)'}</option>)}
          </Select>
        </>}
        <Input label="Customer name" required maxLength={100} value={values.name} onChange={e=>set('name',e.target.value)} />
        <Input label="Contact number" required maxLength={20} value={values.phone} onChange={e=>set('phone',e.target.value)} />
        <Input label="Address" containerClassName="sm:col-span-2" maxLength={200} value={values.address} onChange={e=>set('address',e.target.value)} />
        {!edit && ['delivery','home_service'].includes(values.mode) &&
          Object.entries({barangay:'Barangay',city:'City',province:'Province'}).map(([key,label])=>
            <Input key={key} label={label} required maxLength={100} value={values[key]} onChange={e=>set(key,e.target.value)} />)}
        {!edit && <TransactionFields service={service} values={values} set={set} items={items} setItems={setItems} options={options} max={max} />}
        {prior?.status==='completed' && items.map((line,index)=>{
          const variant=options.variants.find(v=>v.id===line.variant);
          return variant?.ebike && <section className="space-y-2 border-t pt-3 sm:col-span-2" key={line.variant}>
            <h3 className="font-semibold">{variant.name}</h3>
            <UnitFields line={line} original={prior.items[index]} min={prior.date.slice(0,10)}
              onChange={units=>setItems(items.map((item,i)=>i===index?{...item,units}:item))} />
          </section>;
        })}
        {completedSale && <>
          <h3 className="font-semibold sm:col-span-2">Sales documents</h3>
          <Input label={receipt ? 'Receipt / Invoice number' : 'Original reference'} required maxLength={80}
            value={prior?.reference ?? values.reference} readOnly={!!prior} onChange={e=>set('reference',e.target.value)} />
          {hasBike && <Input label="Certificate of Ownership number" maxLength={80} required={!!prior?.certificate}
            value={certificate} onChange={e=>setCertificate(e.target.value)}
            helperText="One per order. Leave unknown numbers blank. All bikes need serial and motor numbers." />}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={receipt} disabled={prior?.receipt} onChange={e=>setReceipt(e.target.checked)} />
            Use this reference as the original sales receipt number
          </label>
        </>}
        {!service && <h3 className="font-semibold sm:col-span-2">Additional historical information</h3>}
        <NoteField label={service?'Technician notes':'Transaction notes'} containerClassName="sm:col-span-2"
          maxLength={2000} value={values.notes} onChange={e=>set('notes',e.target.value)} />
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy?'Saving…':edit?'Save correction':'Save historical record'}</Button>
      </div>
    </form>
  );
}
