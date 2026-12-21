'use server';

import { z } from 'zod';
import { requireFullAccess } from '@/data/auth/guards';

export async function getMessengerSettingsAction() {
  const {supabase} = await requireFullAccess('/admin/settings?tab=integrations');
  const {data,error} = await supabase.rpc('messenger_integration_is_enabled');
  if (error || typeof data !== 'boolean') throw new Error('Integration settings could not be loaded.');
  return {
    enabled:data,
    configured:Boolean(process.env.META_PAGE_ID && process.env.META_PAGE_ACCESS_TOKEN && process.env.META_APP_SECRET && process.env.META_VERIFY_TOKEN),
  };
}

export async function setMessengerEnabledAction(input:unknown) {
  const {supabase} = await requireFullAccess('/admin/settings?tab=integrations');
  const parsed = z.boolean().safeParse(input);
  if (!parsed.success) return {success:false,error:'Choose a valid integration setting.'} as const;
  const {error} = await supabase.from('business_settings')
    .update({messenger_integration_enabled:parsed.data}).eq('id',1).select('id').single();
  if (error) return {success:false,error:'Could not save the Messenger setting. Try again.'} as const;
  return {success:true} as const;
}
