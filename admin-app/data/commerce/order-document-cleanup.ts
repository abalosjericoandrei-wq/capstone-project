import 'server-only';

import { after } from 'next/server';
import { createServiceClient } from '@/data/supabase/service';

export async function purgeOrderDocuments(orderId?: string): Promise<boolean> {
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc('claim_order_document_cleanup', { p_order_id: orderId });
    if (error) throw error;

    if (!data.length) return true;

    if (data.length > 1) {
      const { error: removalError } = await supabase.storage.from('njet-order-documents')
        .remove(data.map(({ object_path }) => object_path));
      if (!removalError) {
        const { error: ackError } = await supabase.from('order_document_cleanup').delete().in('id', data.map(({ id }) => id));
        if (ackError) throw ackError;
        return true;
      }
    }

    const results = await Promise.all(data.map(async ({ id, object_path }) => {
      try {
        const { error: removalError } = await supabase.storage.from('njet-order-documents').remove([object_path]);
        // Missing files are already cleaned up. Keep other failures queued for retry.
        if (removalError && removalError.status !== 404 && removalError.statusCode !== '404') throw removalError;
        const { error: ackError } = await supabase.from('order_document_cleanup').delete().eq('id', id);
        if (ackError) throw ackError;
        return true;
      } catch {
        console.warn('Private order document cleanup failed. The file remains queued for retry.');
        return false;
      }
    }));
    return results.every(Boolean);
  } catch {
    console.warn('Could not claim private order documents for cleanup.');
    return false;
  }
}

export function queueOrderDocumentCleanup(orderId: string) {
  try {
    after(() => purgeOrderDocuments(orderId).then(() => undefined));
  } catch {
    console.warn('Immediate private order document cleanup could not start. The scheduled worker will retry.');
  }
}
