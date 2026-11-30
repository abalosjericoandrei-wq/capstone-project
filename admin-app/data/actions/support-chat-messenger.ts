'use server';

import { z } from 'zod';
import { getAuthContext } from '@/data/auth/guards';
import { sendMessengerPhoto } from '@/data/support-chat/messenger';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';

const photoSchema = z.object({
  threadId: z.string().uuid(),
  uploadId: z.string().uuid(),
});

export async function sendMessengerPhotoAction(input: unknown) {
  const parsed = photoSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'The Messenger photo request is invalid.' } as const;
  try {
    const context = await getAuthContext();
    if (!context?.profile || !hasPermission(context.profile, PERMISSIONS.supportChatManage)) {
      return { success: false, error: 'You do not have permission to reply to customer chats.' } as const;
    }
    const { data: thread, error } = await context.supabase.from('support_chat_threads')
      .select('id, messenger_psid').eq('id', parsed.data.threadId).eq('channel', 'messenger').maybeSingle();
    if (error || !thread) return { success: false, error: 'This Messenger conversation could not be loaded.' } as const;
    return await sendMessengerPhoto(thread, context.profile, 'uploads/' + context.user.id + '/' + parsed.data.uploadId);
  } catch {
    return { success: false, error: 'The Messenger photo could not be sent. Check the conversation before retrying.' } as const;
  }
}
