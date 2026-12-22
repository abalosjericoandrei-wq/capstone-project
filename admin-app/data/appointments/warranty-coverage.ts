'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { warrantyQueryPolicy } from './task-warranty';
import { createClient } from '@/data/supabase/client';
import type { WarrantyScope } from '@/types/service-warranty';

export function useCoverage(scope: WarrantyScope, id: string, viewer: string, enabled = true) {
  const query = useQuery({
    queryKey: ['warranty-coverage', viewer, scope, id],
    enabled,
    ...warrantyQueryPolicy,
    refetchOnWindowFocus: query => query.state.status !== 'error',
    queryFn: async () => {
      const { data, error } = await createClient().rpc('warranty_snapshot', { p_scope: scope, p_id: id });
      if (error) throw error;
      return data;
    },
  });
  const ids = query.data?.map(unit => unit.id).join(',');
  const { refetch } = query;
  useEffect(() => {
    if (!enabled || !ids || query.isError) return;
    const client = createClient();
    const channels = ids.split(',').map(id => client.channel('warranty:' + id, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, () => void refetch({ cancelRefetch: false }))
      .subscribe());
    return () => { channels.forEach(channel => void client.removeChannel(channel)); };
  }, [enabled, ids, refetch, query.isError]);
  return query;
}

export async function decideWarranty(ids: number[], action: string, reason: string) {
  const { error } = await createClient().rpc('decide_warranty', {
    p_ids: ids, p_action: action, p_reason: reason, p_confirm: true,
  });
  if (error) throw error;
}
