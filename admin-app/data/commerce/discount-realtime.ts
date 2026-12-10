'use client';

import { createClient } from '@/data/supabase/client';

type DiscountEvent = 'changed' | 'connected' | 'disconnected';
type Listener = (event: DiscountEvent) => void;

const listeners = new Set<Listener>();
let connection: 'connected' | 'disconnected' | undefined;
let disconnect: (() => Promise<unknown>) | undefined;
let closing: Promise<unknown> | undefined;

function publish(event: DiscountEvent) {
  listeners.forEach((listener) => listener(event));
}

function connect() {
  if (disconnect || closing || !listeners.size) return;
  const supabase = createClient();
  let active = true;
  const channel = supabase.channel('storefront:discounts', { config: { private: true } })
    .on('broadcast', { event: 'discounts_changed' }, () => {
      if (active) publish('changed');
    });
  disconnect = () => {
    active = false;
    connection = undefined;
    return supabase.removeChannel(channel);
  };
  channel.subscribe((status) => {
    if (!active) return;
    if (status === 'SUBSCRIBED') connection = 'connected';
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') connection = 'disconnected';
    else return;
    publish(connection);
  });
}

export function subscribeDiscountChanges(listener: Listener) {
  listeners.add(listener);
  if (connection) listener(connection);
  connect();
  return () => {
    listeners.delete(listener);
    if (!listeners.size && disconnect) {
      closing = disconnect().catch((error) => {
        console.error('Could not close discount updates.', error);
      }).finally(() => {
        closing = undefined;
        connect();
      });
      disconnect = undefined;
    }
  };
}
