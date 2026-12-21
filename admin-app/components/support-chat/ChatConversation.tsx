'use client';

import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { loadChatMessagePage } from '@/data/support-chat/messages-client';
import { createVisibleRefresh } from '@/data/visible-refresh';
import { createClient } from '@/data/supabase/client';
import {
  deleteSupportChatMessageAction,
  setSupportChatStatusAction,
} from '@/data/actions/support-chat';
import { useMessengerEnabled } from '@/data/support-chat/messenger-settings-client';
import { ChatComposer } from '@/components/support-chat/ChatComposer';
import { ChatMessageList } from '@/components/support-chat/ChatMessageList';
import { useStaffChatRead } from '@/components/support-chat/useStaffChatRead';
import { messengerUrl } from '@/lib/support-chat/messenger-link';
import type { SupportChatMessage } from '@/types/support-chat';

function compareMessages(a: SupportChatMessage, b: SupportChatMessage) {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}

interface ChatConversationProps {
  threadId: string;
  mode: 'customer' | 'staff';
  channel?: 'web' | 'messenger' | 'staff_group';
  userId: string | null;
  realtimeKey?: string;
  status?: 'open' | 'resolved';
  onStatusChange?: (status: 'open' | 'resolved') => void;
  fillHeight?: boolean;
  conversationHeading?: ReactNode;
  onMessageRemoval?: (removed: SupportChatMessage, placeholder: SupportChatMessage) => (() => void) | undefined;
}

export function ChatConversation({
  threadId,
  mode,
  channel = "web",
  userId,
  realtimeKey,
  status = 'open',
  onStatusChange,
  fillHeight = false,
  conversationHeading,
  onMessageRemoval,
}: ChatConversationProps) {
  const messenger = useMessengerEnabled(userId,mode==='staff' && channel==='messenger');
  const messengerReadOnly = mode==='staff' && channel==='messenger' && (messenger.data!==true || messenger.isError);
  const client = useQueryClient();
  const cacheKey = ['staff-chat-messages', userId, threadId] as const;
  const { data: cachedMessages } = useQuery<SupportChatMessage[]>({ queryKey: cacheKey, enabled: false, staleTime: Infinity,
    queryFn: () => client.getQueryData<SupportChatMessage[]>(cacheKey) ?? [] });
  const [customerMessages, setCustomerMessages] = useState<SupportChatMessage[]>([]);
  const messages = mode === 'staff' ? cachedMessages ?? [] : customerMessages;
  const [loading, setLoading] = useState(!cachedMessages);
  const removedIds = useRef(new Map<string, SupportChatMessage>());
  const requestId = useRef(0);
  const refreshLoadedHistory = useRef(false);
  const setMessages = useCallback((update: (current: SupportChatMessage[]) => SupportChatMessage[]) => {
    if (mode === 'staff') {
      client.setQueryData<SupportChatMessage[]>(['staff-chat-messages', userId, threadId], (current) => update(current ?? []));
    } else setCustomerMessages(update);
  }, [client, mode, threadId, userId]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeState, setRealtimeState] = useState<'connecting' | 'connected' | 'offline'>('connecting');

  const conversationRef = useStaffChatRead(threadId, mode === 'staff' && channel !== 'staff_group' && !messengerReadOnly ? messages.at(-1)?.id : undefined);

  const loadPage = useCallback((before?: SupportChatMessage, signal?: AbortSignal) =>
    loadChatMessagePage(mode, threadId, userId, before, signal), [mode, threadId, userId]);

  const loadLatest = useCallback(async (refreshHistory = false, signal?: AbortSignal) => {
    const request = ++requestId.current;
    refreshLoadedHistory.current ||= refreshHistory;
    const oldest = refreshLoadedHistory.current && mode === 'staff'
      ? client.getQueryData<SupportChatMessage[]>(['staff-chat-messages', userId, threadId])?.[0]
      : undefined;
    let result = await loadPage(undefined, signal);
    const latest: SupportChatMessage[] = [];
    let hasMore = false;
    while (result.success && request === requestId.current) {
      latest.push(...result.data);
      hasMore = result.data.length === 50;
      const last = result.data.at(-1);
      if (!hasMore || !oldest || !last || compareMessages(last, oldest) <= 0) break;
      result = await loadPage(last, signal);
    }
    if (request !== requestId.current) return;
    if (!result.success) {
      setError(result.error);
      setLoading(false);
      return;
    }
    setError(null);
    refreshLoadedHistory.current = false;
    const boundary = latest.at(-1);
    latest.reverse();
    setMessages((current) => {
      const older = current.filter((message) =>
        hasMore && boundary && compareMessages(message, boundary) < 0);
      return [...older, ...latest].map((message) => removedIds.current.get(message.id) ?? message);
    });
    setHasOlder((current) => oldest || !hasMore ? hasMore : current || hasMore);
    setLoading(false);
  }, [client, loadPage, mode, setMessages, threadId, userId]);
  useEffect(() => {
    const topic =
      mode === 'customer' && realtimeKey
        ? 'support-chat:guest:' + realtimeKey
        : 'support-chat:thread:' + threadId;
    const supabase = createClient();
    let active = true;
    let refreshHistory = true;
    const controller = new AbortController();
    const refresh = createVisibleRefresh(() => {
      const fullHistory = refreshHistory;
      refreshHistory = false;
      return loadLatest(fullHistory, AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]));
    }, { pollIntervalMs: 60_000, refreshOnVisible: true });
    refresh.request();

    const channel = supabase
      .channel(topic, { config: { private: true } })
      .on('broadcast', { event: 'chat_changed' }, () => refresh.request())
      .on('broadcast', { event: 'chat_removed' }, () => {
        refreshHistory = true;
        refresh.request();
      })
      .subscribe((state) => {
        if (!active) return;
        if (state === 'SUBSCRIBED') {
          setRealtimeState('connected');
          refresh.setPolling(false);
          refreshHistory = true;
          refresh.request();
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
          setRealtimeState('offline');
          refresh.setPolling(true);
        }
      });

    return () => {
      active = false;
      requestId.current += 1;
      controller.abort();
      refresh.dispose();
      void supabase.removeChannel(channel);
    };
  }, [loadLatest, mode, realtimeKey, threadId]);

  const loadOlder = async () => {
    const first = messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    const result = await loadPage(first);
    if (!result.success) {
      setError(result.error);
    } else {
      const older = [...result.data].reverse();
      setMessages((current) => {
        const firstCurrent = current[0];
        return [...older.filter((message) =>
          (!firstCurrent || compareMessages(message, firstCurrent) < 0)).map((message) => removedIds.current.get(message.id) ?? message),
          ...current];
      });
      setHasOlder(result.data.length === 50);
    }
    setLoadingOlder(false);
  };

  const deleteMessage = async (
    messageId: string,
    scope: 'for_you' | 'for_everyone',
  ) => {
    setError(null);
    const removed = messages.find((message) => message.id === messageId);
    if (!removed || removed.deleted_at || removedIds.current.has(messageId)) return;
    const optimistic = mode === 'staff';
    let rollbackPreview: (() => void) | undefined;
    if (optimistic) {
      const placeholder = { ...removed, body: null, image_paths: [], deleted_at: new Date().toISOString() };
      removedIds.current.set(messageId, placeholder);
      setMessages((current) => current.map((message) => message.id === messageId ? placeholder : message));
      if (messages.at(-1)?.id === messageId) rollbackPreview = onMessageRemoval?.(removed, placeholder);
    }

    const result = await deleteSupportChatMessageAction({ messageId, scope }).catch(
      () => ({ success: false as const, error: 'Message could not be deleted. Please try again.' }),
    );
    if (!result.success) {
      removedIds.current.delete(messageId);
      if (optimistic) {
        setMessages((current) => [...current.filter((message) => message.id !== messageId), removed].sort(compareMessages));
        rollbackPreview?.();
      }
      setError(result.error);
    } else if (optimistic) {
      ++requestId.current;
      removedIds.current.delete(messageId);
      void client.invalidateQueries({ queryKey: ['staff-chat-inbox', userId] });
    }
    if (result.success) await loadLatest();
  };

  const toggleStatus = async () => {
    if (!onStatusChange || updatingStatus) return;
    const nextStatus = status === 'open' ? 'resolved' : 'open';
    setUpdatingStatus(true);
    const result = await setSupportChatStatusAction({ threadId, status: nextStatus });
    if (!result.success) setError(result.error);
    else onStatusChange(nextStatus);
    setUpdatingStatus(false);
  };

  return (
    <section ref={conversationRef} className={`flex min-h-0 flex-col overflow-hidden bg-background ${fillHeight ? 'flex-1' : 'h-[min(70dvh,46rem)] rounded-2xl border shadow-sm'}`}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card px-3 py-2 sm:px-4">
        {conversationHeading ?? <div>
          <p className="font-semibold">{mode === 'staff' ? 'Conversation' : 'Messages'}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {realtimeState === 'connected' ? 'Live updates on' : 'Reconnecting…'}
          </p>
        </div>}
        {mode === 'staff' && realtimeState === 'offline' && <p role="status" className="text-xs text-muted-foreground">Reconnecting...</p>}
        {mode === 'customer' && messengerUrl && (
          <a
            href={messengerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center text-xs font-medium text-foreground underline underline-offset-4"
          >
            Prefer Messenger?
          </a>
        )}
        {mode === 'staff' && messengerReadOnly && messenger.data === false && <span className="rounded-md bg-muted px-2 py-1 text-xs">Messenger paused</span>}
        {mode === 'staff' && onStatusChange && (
          <Button variant={null} size={null}
            type="button"
            onClick={toggleStatus}
            disabled={updatingStatus || messengerReadOnly}
            className="min-h-9 gap-2 rounded-full border px-3 hover:bg-accent disabled:opacity-60"
          >
            {updatingStatus ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : status === 'open' ? (
              <Check className="size-4" aria-hidden="true" />
            ) : null}
            {status === 'open' ? 'Resolve chat' : 'Reopen chat'}
          </Button>
        )}
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-2 border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
          <Button variant={null} size={null} type="button" className="ml-auto self-start text-inherit underline" onClick={() => { setError(null); void loadLatest(true); }}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center" role="status">
          <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-label="Loading messages" />
        </div>
      ) : (
        <ChatMessageList
          messages={messages}
          showStaffAvatars={channel === 'staff_group'}
          mode={mode}
          userId={userId}
          hasOlder={hasOlder}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void loadOlder()}
          readOnly={messengerReadOnly}
          onDelete={(id, scope) => void deleteMessage(id, scope)}
        />
      )}

      {messengerReadOnly ? <p role="status" className="border-t p-4 text-sm text-muted-foreground">
        {messenger.isError ? 'Messenger integration status is unavailable. Sending is paused.' :
          messenger.data===false ? 'Facebook Messenger integration is disabled. This conversation is read-only.' : 'Checking Messenger integration...'}
      </p> : <ChatComposer enterToSend={mode === 'staff'} threadId={threadId} userId={userId} canSendPhoto={mode === "staff" && channel === "messenger" && Boolean(userId)}
        onError={setError} onSent={async () => { await loadLatest(); }} />}
    </section>
  );
}
