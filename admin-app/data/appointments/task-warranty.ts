'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/data/supabase/client';
import { appointmentWarrantyGateKey } from './query-keys';

export const warrantyQueryPolicy = {
  staleTime: 5 * 60_000,
  retry: false,
  retryOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchOnMount: (query: { state: { status: string } }) => query.state.status !== 'error',
} as const;

export function useTaskWarrantyChanges(userId: string) {
  const cache = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const client = createClient();
    const pending = new Map<string, ReturnType<typeof setTimeout>>();
    const channel = client.channel('task-warranty:' + userId, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, ({ payload }) => {
        const id = payload?.appointmentId;
        if (typeof id !== 'string') return;
        // Starting a case, linking a unit and saving a decision can occur together.
        clearTimeout(pending.get(id));
        pending.set(id, setTimeout(() => {
          pending.delete(id);
          for (const queryKey of [
            appointmentWarrantyGateKey(userId, id),
            ['staff-warranty-details', userId, id],
            ['staff-warranty-preview', userId, id],
            ['warranty-coverage', userId, 'appointment', id],
          ]) {
            void cache.invalidateQueries({ queryKey, predicate: q => q.state.status !== 'error' },
              { cancelRefetch: false });
          }
        }, 250));
      }).subscribe();
    return () => {
      pending.forEach(timer => clearTimeout(timer));
      void client.removeChannel(channel);
    };
  }, [cache, userId]);
}
