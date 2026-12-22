import { HomeCreditProcessingFields } from '@/components/admin/commerce/HomeCreditProcessingFields';
import { UnitFields } from './UnitFields';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { formatPhp } from '@/lib/commerce';
import { saleAmounts, type Options, type Line } from '@/lib/validations/legacy';
import { parseOrderUnitCost } from '@/lib/validations/order-item-costs';

export const emptyLine: Line = { variant:'',quantity:'1',price:'',discount:'0',cost:'',serial:'' };

export function TransactionFields({service,values,set,items,setItems,options,max}:{
  service:boolean;
  values:Record<string,string>;
  set:(key:string,value:string)=>void;
  items:Line[];
  setItems:(items:Line[])=>void;
  options:Options;
  max:string;
}) {
  const amount = (key:string)=>parseOrderUnitCost(values[key]) ?? 0;
  const money = (key:string,label:string)=>(
    <Input label={label+' (PHP)'} required inputMode="decimal" value={values[key]} onChange={e=>set(key,e.target.value)} />
  );
  const when = (key:string,label:string)=>(
    <Input type="datetime-local" min={values.date} max={max} required label={label+' (Manila)'}
      value={values[key]} onChange={e=>set(key,e.target.value)} />
  );
  const method = (
    <Select label="Payment method" value={values.method} onValueChange={v=>set('method',v)}>
      <option value="">Choose method</option>
      <option value="cash">Cash</option>
      <option value="online">Online</option>
      <option value="home_credit">Home Credit</option>
      {service && <option value="other">Other</option>}
    </Select>
  );
  if (service) return <>
    <Select label="Service type" value={values.serviceType} onValueChange={v=>set('serviceType',v)}>
      <option value="">Choose service</option>
      <option value="maintenance">Maintenance</option>
      <option value="repair">Repair</option>
      <option value="inspection">Inspection</option>
      <option value="other">Other</option>
    </Select>
    {Object.entries({make:'E-bike make',model:'Model',serial:'Serial number',issue:'Customer concern',
      diagnosis:'Diagnosis',work:'Services performed',parts:'Parts replaced'}).map(([key,label])=>(
      <Input key={key} label={label} required={['make','model','issue'].includes(key)}
        value={values[key]} onChange={e=>set(key,e.target.value)} />
    ))}
    {money('labor','Labor')}
    {money('partsCost','Parts')}
    <p className="sm:col-span-2 font-semibold">Total service charge {formatPhp(amount('labor')+amount('partsCost'))}</p>
    <Select label="Payment status" value={values.outcome} onValueChange={v=>set('outcome',v)}>
      <option value="">Choose status</option>
      <option value="paid">Paid</option>
      <option value="unpaid">Unpaid</option>
      <option value="warranty_covered">Warranty covered</option>
      <option value="no_charge">No charge</option>
      <option value="unknown">Unknown</option>
    </Select>
    {values.outcome==='paid' && method}
  </>;

  const {total,cost} = saleAmounts(items);
  const collected = amount('paid')+amount('deposit');
  const balance = total-collected;
  const cancelled = values.status==='cancelled';
  return <>
    <h3 className="font-semibold sm:col-span-2">Product information</h3>
    {items.map((line,index)=>{
      const change = (key:string,value:string)=>setItems(items.map((item,i)=>i===index?{...item,[key]:value}:item));
      return <section key={index} className="grid gap-3 rounded-xl border p-3 sm:col-span-2 sm:grid-cols-2">
        <Select label="Product / variant / SKU" containerClassName="sm:col-span-2"
          value={line.variant} onValueChange={v=>setItems(items.map((item,i)=>i===index && item.variant!==v ? {...item,variant:v,units:undefined}:item))}>
          <option value="">Choose variant</option>
          {options.variants.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        </Select>
        <Input label="Quantity" type="number" min={1} max={99} required value={line.quantity}
          onChange={e=>change('quantity',e.target.value)} />
        {options.variants.find(v=>v.id===line.variant)?.ebike && <UnitFields line={line} min={values.date.slice(0,10)}
          onChange={units=>setItems(items.map((item,i)=>i===index?{...item,units}:item))} />}
        <h4 className="text-sm font-semibold sm:col-span-2">Pricing</h4>
        {(['price','discount','cost'] as const).map(key=>(
          <Input key={key} label={{price:'Unit price (PHP)',discount:'Unit discount (PHP)',cost:'Unit cost (PHP)'}[key]}
            inputMode="decimal" required={key!=='cost'} placeholder={key==='cost'?'Unknown':undefined}
            value={line[key]} onChange={e=>change(key,e.target.value)} />
        ))}
        {items.length>1 && <Button type="button" variant="outline" className="self-end"
          onClick={()=>setItems(items.filter((_,i)=>i!==index))}>Remove product</Button>}
      </section>;
    })}
    <div className="sm:col-span-2"><Button type="button" variant="outline" disabled={items.length>=99}
      onClick={()=>setItems([...items,emptyLine])}>Add product</Button></div>
    <h3 className="font-semibold sm:col-span-2">Payment information</h3>
    {method}
    {values.method==='online' && <Select label="Provider" value={values.provider} onValueChange={v=>set('provider',v)}>
      <option value="">Choose provider</option>
      <option value="gcash">GCash</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option>
    </Select>}
    {values.method==='home_credit' && !cancelled && <>
      <div className="sm:col-span-2">
        <HomeCreditProcessingFields totalMinor={total} values={{
          accountNo: values.accountNo,
          downpayment: values.deposit,
          termsMonths: values.termsMonths,
          monthlyPayment: values.monthlyPayment,
        }} onChange={agreement=>{
          if (agreement.accountNo !== values.accountNo) set('accountNo',agreement.accountNo);
          else if (agreement.downpayment !== values.deposit) set('deposit',agreement.downpayment);
          else if (agreement.termsMonths !== values.termsMonths) set('termsMonths',agreement.termsMonths);
          else if (agreement.monthlyPayment !== values.monthlyPayment) set('monthlyPayment',agreement.monthlyPayment);
        }} />
      </div>
      {amount('deposit')>0 && <>
        {when('depositDate','Down payment date')}
        <Select label="Down payment method" value={values.depositMethod} onValueChange={v=>set('depositMethod',v)}>
          <option value="">Choose method</option><option value="cash">Cash</option><option value="other">Other</option>
        </Select>
      </>}
      {total>amount('deposit') && when('financeDate','Financing date')}
    </>}
    {money('paid',values.method==='home_credit'?'Financing settlement':'Amount paid')}
    {amount('paid')>0 && when('paidDate','Collection time')}
    <div className="space-y-1 rounded-lg bg-muted p-3 text-sm sm:col-span-2" aria-live="polite">
      <p>Total {formatPhp(total)} · Cost {cost===null?'Incomplete':formatPhp(cost)}</p>
      {!cancelled && <>
        <p>Collected {formatPhp(collected)} · Due {formatPhp(balance)} · {balance===0?'Paid':collected?'Partially paid':'Unpaid'}</p>
        <p>Gross profit {cost===null?'Incomplete cost data':formatPhp(total-cost)}</p>
      </>}
    </div>
  </>;
}
