'use client';

import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  markAdminNotificationReadAction,
  markAllAdminNotificationsReadAction,
} from '@/data/actions/admin-notifications';
import { createClient } from '@/data/supabase/client';
import { REALTIME_FALLBACK_MS } from '@/data/visible-refresh';
import { useRealtimeChanges } from '@/components/realtime/useRealtimeChanges';

const notificationsQueryPrefix = (userId: string) =>
  ['admin-notifications', userId] as const;

export function useAdminNotifications(
  userId: string,
  subscribeRealtime = true,
  limit = 50
) {
  const queryClient = useQueryClient();
  const queryKey = [...notificationsQueryPrefix(userId), limit] as const;
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: notificationsQueryPrefix(userId),
    });
  }, [queryClient, userId]);

  const connection = useRealtimeChanges(
    'admin-notifications-' + userId,
    subscribeRealtime && userId ? ['notifications'] : [],
    refresh,
  );
  return useQuery({
    queryKey,
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const supabase = createClient();
      const [notifications, unread] = await Promise.all([
        supabase.from('notifications').select('*').eq('recipient_user_id', userId)
          .order('created_at', { ascending: false }).order('id', { ascending: false })
          .limit(limit + 1).abortSignal(signal),
        supabase.from('notifications').select('id', { count: 'exact', head: true })
          .eq('recipient_user_id', userId).is('read_at', null).abortSignal(signal),
      ]);
      if (notifications.error || unread.error) throw new Error('Could not load notifications.');
      return {
        notifications: notifications.data.slice(0, limit),
        unreadCount: unread.count ?? 0,
        hasMore: notifications.data.length > limit,
      };
    },
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchInterval: connection === 'disconnected' ? REALTIME_FALLBACK_MS : false,
    refetchIntervalInBackground: false,
  });
}

export function useAdminNotificationActions(userId: string) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<{ success: boolean; error?: string }>) => {
    setError(null);
    try {
      const result = await action();
      if (!result.success) {
        setError(result.error ?? 'Could not update notifications.');
        return false;
      }
      await queryClient.invalidateQueries({
        queryKey: notificationsQueryPrefix(userId),
      });
      return true;
    } catch (caught) {
      console.error('Could not update notifications.', caught);
      setError('Could not update notifications. Please try again.');
      return false;
    }
  };

  return {
    error,
    markRead: (notificationId: string) =>
      run(() => markAdminNotificationReadAction(notificationId)),
    markAllRead: () => run(markAllAdminNotificationsReadAction),
  };
}
