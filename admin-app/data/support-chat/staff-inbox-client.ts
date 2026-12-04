'use client';

import { infiniteQueryOptions } from '@tanstack/react-query';
import { createClient } from '@/data/supabase/client';
import type { SupportChatThread } from '@/types/support-chat';

export type InboxStatus = 'all' | 'open' | 'resolved';
export type InboxCursor = { lastMessageAt: string; threadId: string } | null;
const pageSize = 50;

export function staffInboxOptions(userId: string, search: string, status: InboxStatus | 'staff_group') {
  return infiniteQueryOptions({
    queryKey: ['staff-chat-inbox', userId, search, status],
    initialPageParam: null as InboxCursor,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await createClient().rpc('support_chat_list_threads', {
        p_status: status === 'all' ? null : status,
        p_search: search || null,
        p_before_last_message_at: pageParam?.lastMessageAt ?? null,
        p_before_thread_id: pageParam?.threadId ?? null,
        p_limit: pageSize,
      }).abortSignal(signal);
      if (error) throw new Error('The chat inbox could not be loaded.');
      return data ?? [];
    },
    getNextPageParam: (page): InboxCursor | undefined => {
      const last = page.at(-1);
      return page.length === pageSize && last
        ? { lastMessageAt: last.last_message_at, threadId: last.id }
        : undefined;
    },
    retry: false,
    staleTime: 30_000,
    gcTime: 15 * 60_000,
  });
}

export function isCompleteInbox(pages: SupportChatThread[][]) {
  return (pages.at(-1)?.length ?? pageSize) < pageSize;
}
