import { homeCreditProcessingSchema } from '@/lib/validations/home-credit-processing';
import { documentNumber } from './order-documents';
import { z } from 'zod';
import { parseOrderUnitCost } from '@/lib/validations/order-item-costs';

const money = z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine(v => parseOrderUnitCost(v) !== null);
const optionalId = z.union([z.literal(''), z.string().uuid()]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const contact = z.object({
  name: z.string().trim().min(2).max(100), phone: z.string().regex(/^[+0-9][0-9 ()-]{6,19}$/),
  branch: z.string().uuid(), address: z.string().max(200), notes: z.string().max(2000),
  confirmed: z.literal('yes'),
});
const common = contact.extend({
  offline: optionalId, customer: optionalId, staff: optionalId, reference: z.string().trim().min(1).max(80),
  barangay:z.string().max(100),city:z.string().max(100),province:z.string().max(100),
  date, finished: date.or(z.literal('')),
});
const identifier = z.string().trim().max(100).regex(/^[A-Za-z0-9._/-]*$/);
const item = z.object({
  units: z.array(z.object({ serial:identifier, motor:identifier, handover:z.iso.date().or(z.literal('')) })).max(99).optional(),
  variant: z.string().uuid(), quantity: z.string().regex(/^[1-9]\d?$/),
  price: money, discount: money, cost: money.or(z.literal('')), serial: z.string().max(500),
});
export type Line = z.infer<typeof item>;
export function saleAmounts(items: Line[]) {
  let total = 0;
  let cost = 0;
  let incomplete = false;
  for (const line of items) {
    const quantity = Number(line.quantity);
    const unit = parseOrderUnitCost(line.cost);
    if (unit === null) incomplete = true;
    else cost += quantity * unit;
    total += quantity * ((parseOrderUnitCost(line.price) ?? 0) - (parseOrderUnitCost(line.discount) ?? 0));
  }
  return { total, cost: incomplete ? null : cost };
}
const order = common.extend({
  certificate:documentNumber.optional(), receipt:z.boolean().optional(), kind: z.literal('order'), mode:z.enum(['pickup','delivery']), status: z.enum(['completed','cancelled']),
  method: z.enum(['cash','online','home_credit']), provider: z.enum(['','gcash','bank_transfer','card']),
  paid: money, paidDate: date.or(z.literal('')), deposit: money, depositDate: date.or(z.literal('')),
  depositMethod: z.enum(['cash','other','']), financeDate: date.or(z.literal('')),
  accountNo:z.string().default(''), termsMonths:z.string().default(''), monthlyPayment:z.string().default(''),
  items: z.array(item).min(1).max(99),
});
const service = common.extend({
  kind: z.literal('service'), mode:z.enum(['branch_visit','home_service']), status: z.enum(['completed','cancelled','no_show']),
  make: z.string().trim().min(1).max(80), model: z.string().trim().min(1).max(100),
  serial: z.string().max(100), serviceType: z.enum(['maintenance','repair','inspection','other']),
  issue: z.string().trim().min(5).max(2000), diagnosis: z.string().max(2000),
  work: z.string().trim().min(3).max(2000).or(z.literal('')), parts: z.string().max(1000),
  labor: money, partsCost: money, outcome: z.enum(['paid','unpaid','unknown','warranty_covered','no_charge']),
  method: z.enum(['','cash','online','home_credit','other']),
});
export const legacyInput = z.union([contact.extend({id:z.string().uuid(),revision:z.number().int().positive(),certificate:documentNumber.optional(),expectedCertificate:z.string().optional(),receipt:z.boolean().optional(),items:z.array(item).max(99).optional()}),order,service])
  .superRefine((v,ctx) => {
    if ('id' in v) return;
    const fail = (message:string) => ctx.addIssue({code:'custom',message});
    if (['delivery','home_service'].includes(v.mode) && ![v.address,v.barangay,v.city,v.province].every(s=>s.trim()))
      fail('Enter the complete original address.');
    if (v.kind==='order' && v.mode==='delivery' && v.method==='home_credit') fail('Home Credit requires pickup.');
    if (v.status==='completed' && (!v.finished || v.finished<v.date)) fail('Check the completion date.');
    if (v.kind==='service') {
      if (v.outcome==='paid' && (!v.method || Number(v.labor)+Number(v.partsCost)===0)) fail('Enter the paid charge and method.');
      if (v.status!=='completed' && (Number(v.labor)+Number(v.partsCost)>0 || !['no_charge','unknown'].includes(v.outcome)))
        fail('Use zero charges and no charge or unknown for cancelled or missed visits.');
      if (!v.staff && v.status!=='cancelled') fail('Select the branch technician.');
      if (['no_charge','warranty_covered'].includes(v.outcome) && Number(v.labor)+Number(v.partsCost)>0)
        fail('Check the service charge and payment status.');
      return;
    }
    const { total } = saleAmounts(v.items);
    if (v.method==='home_credit' && v.status==='completed') {
      const agreement = homeCreditProcessingSchema.safeParse({
        accountNo:v.accountNo, downpayment:v.deposit, termsMonths:v.termsMonths, monthlyPayment:v.monthlyPayment,
      });
      if (!agreement.success) fail(agreement.error.issues[0].message);
      else if (agreement.data.downpayment < total && agreement.data.monthlyPayment === 0)
        fail('Enter a monthly payment greater than zero for financed balances.');
    }
    const paid = parseOrderUnitCost(v.paid)!;
    const deposit = parseOrderUnitCost(v.deposit)!;
    if (v.method==='online' && !v.provider) fail('Select a payment provider.');
    if (deposit && !v.depositMethod) fail('Select a down payment method.');
    if (new Set(v.items.map(i=>i.variant)).size !== v.items.length) fail('Combine duplicate variants.');
    if (v.items.some(i=>Number(i.price)<Number(i.discount))) fail('Discount exceeds selling price.');
    if (total>2147483647 || paid+deposit>total || (v.status==='cancelled' && paid+deposit))
      fail('Check the order total and collections.');
    if ((paid && v.paidDate<v.date) || (deposit && (v.depositDate<v.date || v.depositDate>v.finished)))
      fail('Check the collection dates.');
    if (v.method==='home_credit' && v.status==='completed' && total>deposit &&
        (v.financeDate<v.date || (paid && v.paidDate<v.financeDate))) fail('Check financing and settlement dates.');
  });

const option = z.object({id:z.string().uuid(),name:z.string()});
export const optionsSchema = z.object({
  cutoff:z.string().nullable(),branches:z.array(option),variants:z.array(option.extend({ebike:z.boolean()})),
  staff:z.array(option.extend({branch:z.string().nullable(),technician:z.boolean(),onCall:z.boolean().default(false)})),
  customers:z.array(z.object({id:z.string().nullable(),offline:z.string().nullable(),name:z.string(),phone:z.string(),address:z.string()})),
});
export type Options = z.infer<typeof optionsSchema>;
export const ledgerSchema = z.object({total:z.number(),rows:z.array(z.object({
  id:z.string(),revision:z.number(),encoded_at:z.string(),encoded_by:z.string(),details:z.union([order,service]),
}))});
export type Entry = z.infer<typeof ledgerSchema>['rows'][number];
export const filterSchema = z.object({
  kind:z.enum(['order','service']),search:z.string().trim().max(100),branch:optionalId,
  from:z.string().date().or(z.literal('')),to:z.string().date().or(z.literal('')),
  status:z.enum(['','completed','cancelled','no_show']),page:z.number().int().positive().max(100000),
});
