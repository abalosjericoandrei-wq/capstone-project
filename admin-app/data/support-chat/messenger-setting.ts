import 'server-only';

import { createServiceClient } from '@/data/supabase/service';

export async function isMessengerEnabled() {
  const {data,error} = await createServiceClient().rpc('messenger_integration_is_enabled');
  if (error || typeof data !== 'boolean') throw new Error('Messenger integration status is unavailable.');
  return data;
}
