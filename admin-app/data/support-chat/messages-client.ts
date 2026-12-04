'use client';

import { loadSupportChatMessagesAction } from '@/data/actions/support-chat';
import { createClient } from '@/data/supabase/client';
import type { SupportChatMessage } from '@/types/support-chat';

export async function loadChatMessagePage(
  mode: 'staff' | 'customer', threadId: string, userId: string | null,
  before?: SupportChatMessage, signal?: AbortSignal,
) {
  if (mode !== 'staff' && !userId) return loadSupportChatMessagesAction({
    threadId, beforeCreatedAt: before?.created_at, beforeId: before?.id,
  });
  const supabase = createClient();
  const requestSignal = signal ?? AbortSignal.timeout(10_000);
  if (mode !== 'staff') {
    let query = supabase.from('support_chat_messages')
      .select('id, sender_role, sender_user_id, sender_name, body, deleted_at, created_at, external_message_id, image_paths')
      .eq('thread_id', threadId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50);
    if (before) query = query.or('created_at.lt.' + before.created_at +
      ',and(created_at.eq.' + before.created_at + ',id.lt.' + before.id + ')');
    const { data, error } = await query.abortSignal(requestSignal);
    return error ? { success: false as const, error: 'Chat history could not be loaded.' }
      : { success: true as const, data: data ?? [] };
  }
  const { data, error } = await supabase.rpc('support_chat_staff_history', {
    p_thread_id: threadId,
    p_before_created_at: before?.created_at ?? null,
    p_before_id: before?.id ?? null,
  }).abortSignal(requestSignal);
  return error ? { success: false as const, error: 'Chat history could not be loaded.' }
    : { success: true as const, data: data ?? [] };
}
