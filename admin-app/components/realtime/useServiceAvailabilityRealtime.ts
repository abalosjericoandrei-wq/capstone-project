'use client';

import { useEffect, useState } from 'react';
import { createVisibleRefresh } from '@/data/visible-refresh';
import { createClient } from '@/data/supabase/client';
import type { RealtimeConnectionState } from '@/types/realtime';

export function useServiceAvailabilityRealtime(
  branchId: string,
  onChange: () => void
) {
  const [connection, setConnection] = useState<{
    branchId: string;
    state: RealtimeConnectionState;
  }>({ branchId: '', state: 'idle' });
  const currentConnection = !branchId
    ? 'idle'
    : connection.branchId === branchId
      ? connection.state
      : 'connecting';

  useEffect(() => {
    if (!branchId) return;
    const supabase = createClient();
    let active = true;
    const refresh = createVisibleRefresh(onChange);
    let disconnected = false;
    const channel = supabase
      .channel(`service-availability:${branchId}`, { config: { private: true } })
      .on('broadcast', { event: 'availability_changed' }, () => {
        if (!active) return;
        refresh.request();
      })
      .subscribe((status) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          setConnection({ branchId, state: 'connected' });
          if (disconnected) refresh.request();
          disconnected = false;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          disconnected = true;
          setConnection({ branchId, state: 'disconnected' });
        }
      });

    return () => {
      active = false;
      refresh.dispose();
      void supabase.removeChannel(channel);
    };
  }, [branchId, onChange]);

  return currentConnection;
}
