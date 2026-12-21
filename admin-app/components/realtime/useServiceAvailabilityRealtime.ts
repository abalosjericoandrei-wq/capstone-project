'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { createVisibleRefresh } from '@/data/visible-refresh';
import { createClient } from '@/data/supabase/client';
import type { RealtimeConnectionState } from '@/types/realtime';

type AvailabilityListener = {
  onChange: () => void;
  onStatus: (state: RealtimeConnectionState) => void;
};

const subscriptions = new Map<string, ReturnType<typeof subscribeToBranch>>();

function subscribeToBranch(branchId: string) {
  const supabase = createClient();
  const listeners = new Set<AvailabilityListener>();
  let state: RealtimeConnectionState = 'connecting';
  let active = true;
  const channel = supabase
    .channel(`service-availability:${branchId}`, { config: { private: true } })
    .on('broadcast', { event: 'availability_changed' }, () => {
      if (active) for (const listener of listeners) listener.onChange();
    })
    .subscribe((status) => {
      if (!active) return;
      if (status === 'SUBSCRIBED') {
        if (state === 'disconnected') for (const listener of listeners) listener.onChange();
        state = 'connected';
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        state = 'disconnected';
      }
      for (const listener of listeners) listener.onStatus(state);
    });
  return {
    add(listener: AvailabilityListener) {
      listeners.add(listener);
      listener.onStatus(state);
    },
    remove(listener: AvailabilityListener) {
      listeners.delete(listener);
      if (listeners.size) return;
      active = false;
      subscriptions.delete(branchId);
      void supabase.removeChannel(channel);
    },
  };
}

export function useServiceAvailabilityRealtime(
  branchId: string,
  onChange: () => void | Promise<unknown>,
) {
  const notifyChange = useEffectEvent(onChange);
  const [connection, setConnection] = useState<{
    branchId: string;
    state: RealtimeConnectionState;
  }>({ branchId: '', state: 'idle' });

  useEffect(() => {
    if (!branchId) return;
    const subscription = subscriptions.get(branchId) ?? subscribeToBranch(branchId);
    subscriptions.set(branchId, subscription);
    const refresh = createVisibleRefresh(() => notifyChange());
    const listener: AvailabilityListener = {
      onChange: () => refresh.request(),
      onStatus: (state) => setConnection({ branchId, state }),
    };
    subscription.add(listener);
    return () => {
      refresh.dispose();
      subscription.remove(listener);
    };
  }, [branchId]);

  return !branchId ? 'idle' : connection.branchId === branchId ? connection.state : 'connecting';
}
