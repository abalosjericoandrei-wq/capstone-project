import { Input } from '@/components/ui/Input';
import type { Line } from '@/lib/validations/legacy';

type Unit = NonNullable<Line['units']>[number];

export function identification(line: Line) {
  const count = /^[1-9]\d?$/.test(line.quantity) ? Number(line.quantity) : 0;
  const single = count === 1 && /^[A-Za-z0-9._/-]{1,100}$/.test(line.serial.trim());
  return Array.from({length:count}, (_,i) => line.units?.[i] ?? {
    serial: single ? line.serial.trim() : '', motor:'', handover:'',
  });
}

export function UnitFields({line,original,onChange,min}:{
  line:Line; original?:Line; onChange:(units:Unit[])=>void; min:string;
}) {
  const units = identification(line);
  return <section className="min-w-0 space-y-2 sm:col-span-2">
    <h4 className="text-sm font-semibold">Unit identification</h4>
    {line.serial && <p className="break-words text-sm">Original identifiers: {line.serial}</p>}
    <p className="text-xs text-muted-foreground">Leave unknown values blank. Coverage requires both identifiers, a documented handover date and a valid wheel category.</p>
    {units.map((unit,i)=>{
      const old = original?.units?.[i];
      const locked = Boolean(old?.serial && old.motor);
      const change = (key:keyof Unit,value:string) => onChange(units.map((u,j)=>i===j?{...u,[key]:value}:u));
      return <fieldset key={i} className="grid min-w-0 gap-2 sm:grid-cols-2">
        {units.length>1 && <legend className="mb-1 text-sm font-medium">Unit {i+1}</legend>}
        {(['serial','motor'] as const).map(key=><Input key={key} label={key==='serial'?'Serial number':'Motor number'}
          maxLength={100} value={unit[key]} readOnly={locked} onChange={e=>change(key,e.target.value)} />)}
        <Input label="Original handover date" type="date" min={min} value={unit.handover}
          readOnly={locked && Boolean(old?.handover)} onChange={e=>change('handover',e.target.value)} />
        {(!unit.serial || !unit.motor || !unit.handover) && <p className="self-end text-xs text-muted-foreground">Incomplete — warranty not established.</p>}
      </fieldset>;
    })}
  </section>;
}
