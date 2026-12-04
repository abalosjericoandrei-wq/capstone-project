'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { createVisibleRefresh } from '@/data/visible-refresh';
import { createClient } from '@/data/supabase/client';
import { postgresRealtimeTopic } from '@/data/supabase/postgres-realtime-topic';
import type { RealtimeConnectionState, RealtimeTable } from '@/types/realtime';

export function useRealtimeChanges(
  channelName: string,
  tables: readonly RealtimeTable[],
  onChange: (table?: RealtimeTable) => void | Promise<unknown>
) {
  const notifyChange = useEffectEvent(onChange);
  const tableKey = tables.join(',');
  const subscriptionKey = `${channelName}:${tableKey}`;
  const [connection, setConnection] = useState<{
    key: string;
    state: RealtimeConnectionState;
  }>({ key: '', state: 'connecting' });
  const currentConnection = !tableKey
    ? 'idle'
    : connection.key === subscriptionKey
      ? connection.state
      : 'connecting';

  useEffect(() => {
    if (!tableKey) return;
    const supabase = createClient();
    const watchedTables = tableKey.split(',').filter(isRealtimeTable);
    let active = true;
    let disconnected = false;
    const channel = supabase.channel(postgresRealtimeTopic(channelName));
    let changedTable: RealtimeTable | undefined;
    const refresh = createVisibleRefresh(() => {
      const table = changedTable;
      changedTable = undefined;
      return notifyChange(table);
    });
    const scheduleChange = (table: RealtimeTable) => {
      if (!active) return;
      if (!changedTable || table === 'roles' || table === 'users') changedTable = table;
      refresh.request();
    };

    for (const table of watchedTables) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => scheduleChange(table)
      );
    }

    channel.subscribe((status) => {
      if (!active) return;
      if (status === 'SUBSCRIBED') {
        setConnection({ key: subscriptionKey, state: 'connected' });
        if (disconnected) refresh.request();
        disconnected = false;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        disconnected = true;
        setConnection({ key: subscriptionKey, state: 'disconnected' });
      }
    });

    return () => {
      active = false;
      refresh.dispose();
      void supabase.removeChannel(channel);
    };
  }, [channelName, subscriptionKey, tableKey]);

  return currentConnection;
}

function isRealtimeTable(value: string): value is RealtimeTable {
  return [
    'orders',
    'order_items',
    'order_home_credit_details',
    'order_documents',
    'order_invoices',
    'payment_recipients',
    'service_appointments',
    'branch_inventory',
    'product_variants',
    'products',
    'users',
    'roles',
    'branches',
    'service_appointment_internal_notes',
    'service_appointment_cancellation_requests',
    'service_appointment_closures',
    'product_categories',
    'product_subcategories',
    'ebike_units',
    'inventory_movements',
    'branch_transfers',
    'branch_transfer_items',
    'branch_transfer_units',
    'notifications',
    'crm_follow_ups',
  ].includes(value);
}
