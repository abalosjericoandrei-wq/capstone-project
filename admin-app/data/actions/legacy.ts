'use server';

import { z } from 'zod';

import { requireFullAccess } from '@/data/auth/guards';
import { filterSchema, ledgerSchema, legacyInput, optionsSchema } from '@/lib/validations/legacy';

export async function legacyOptions() {
  const { supabase } = await requireFullAccess('/admin/legacy-data');
  const {data,error} = await supabase.rpc('legacy_options');
  if (error) throw new Error('Historical data is unavailable.');
  return optionsSchema.parse(data);
}

export async function legacyLedger(input:unknown) {
  const { supabase } = await requireFullAccess('/admin/legacy-data');
  const f = filterSchema.parse(input);
  const {data,error} = await supabase.rpc('legacy_ledger',{f});
  if (error) throw new Error('Could not load historical records.');
  return ledgerSchema.parse(data);
}

export async function saveLegacy(input:unknown) {
  const { supabase } = await requireFullAccess('/admin/legacy-data');
  const result = legacyInput.safeParse(input);
  if (!result.success) return 'Check the historical record fields.';
  const {error} = await supabase.rpc('save_legacy_entry',{d:result.data});
  if (!error) return null;
  if (error.code==='23505') return 'This receipt, variant, serial or motor number is already recorded. Check the original documents.';
  return error.code==='P0001' ? error.message : 'Could not save this record. Check the dates, amounts and branch.';
}

export async function historicalContacts(search:string,page:number) {
  const {supabase} = await requireFullAccess('/admin/crm');
  const {data,error} = await supabase.rpc('legacy_contacts',{
    q:z.string().trim().max(100).parse(search),
    page_number:z.number().int().positive().max(100000).parse(page),
  });
  if(error) throw new Error('Could not load historical customers.');
  return z.array(z.object({
    id:z.string().uuid(),
    history:z.array(z.object({
      name:z.string(),phone:z.string(),date:z.string(),branch:z.string(),kind:z.string(),
      reference:z.string(),status:z.string(),
      units:z.array(z.object({model:z.string(),serial:z.string(),motor:z.string()})),
    })).min(1),
  })).parse(data);
}
