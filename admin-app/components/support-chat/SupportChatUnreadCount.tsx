'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/data/supabase/client';
import { REALTIME_FALLBACK_MS, createVisibleRefresh } from '@/data/visible-refresh';
import { subscribeStaffChatInbox } from '@/data/support-chat/staff-inbox-realtime';

interface SupportChatUnreadCountProps {
  userId: string | null;
  compact?: boolean;
}

export function SupportChatUnreadCount({
  userId,
  compact = false,
}: SupportChatUnreadCountProps) {
  const [connected, setConnected] = useState(false);
  const { data: count = null, isError: hasError, refetch } = useQuery({
    queryKey: ['staff-chat-unread-count', userId],
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const { data, error } = await createClient().rpc('support_chat_unread_count').abortSignal(signal);
      if (error || data == null) throw new Error('Unread chats could not be loaded.');
      return data;
    },
    staleTime: REALTIME_FALLBACK_MS,
    refetchInterval: connected ? false : REALTIME_FALLBACK_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });

  useEffect(() => {
    if (!userId) return;
    const refresh = createVisibleRefresh(() => refetch({ cancelRefetch: false }));
    const unsubscribe = subscribeStaffChatInbox((event) => {
      if (event === 'offline') setConnected(false);
      else {
        if (event === 'connected') setConnected(true);
        refresh.request();
      }
    });
    return () => {
      refresh.dispose();
      unsubscribe();
    };
  }, [refetch, userId]);

  if ((count === null || count === 0) && !hasError) return null;

  const label = hasError
    ? 'Unread conversations could not be refreshed'
    : `${count} unread ${count === 1 ? 'conversation' : 'conversations'}`;

  return (
    <span
      aria-label={label}
      aria-live="polite"
      aria-atomic="true"
      title={label}
      className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
        compact
          ? 'absolute right-0 top-0'
          : 'ml-auto'
      } ${
        hasError
          ? 'bg-destructive text-destructive-foreground'
          : 'bg-primary text-primary-foreground'
      }`}
    >
      {hasError ? '!' : count !== null && count > 99 ? '99+' : count}
    </span>
  );
}
