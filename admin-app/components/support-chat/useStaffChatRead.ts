import { useEffect, useRef } from 'react';
import { createClient } from '@/data/supabase/client';

export function useStaffChatRead(threadId: string, messageId: string | undefined) {
  const conversation = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = conversation.current;
    if (!element || !messageId) return;

    let active = true;
    let started = false;
    const controller = new AbortController();
    const markRead = () => {
      if (!active || started || document.visibilityState !== 'visible'
        || !document.hasFocus() || !element.getClientRects().length) return;

      started = true;
      void createClient().rpc('support_chat_mark_thread_read', {
        p_thread_id: threadId, p_message_id: messageId,
      }).abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]))
        .then(({ error }) => { if (error) started = false; }, () => { started = false; });
    };

    const observer = new ResizeObserver(markRead);
    observer.observe(element);
    window.addEventListener('focus', markRead);
    document.addEventListener('visibilitychange', markRead);
    markRead();

    return () => {
      active = false;
      controller.abort();
      observer.disconnect();
      window.removeEventListener('focus', markRead);
      document.removeEventListener('visibilitychange', markRead);
    };
  }, [threadId, messageId]);

  return conversation;
}
