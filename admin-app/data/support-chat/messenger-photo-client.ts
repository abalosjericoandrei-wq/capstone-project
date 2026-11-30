'use client';

import { sendMessengerPhotoAction } from '@/data/actions/support-chat-messenger';
import { createClient } from '@/data/supabase/client';
import { MESSENGER_IMAGE_BUCKET } from '@/lib/support-chat/messenger-images';

export async function uploadAndSendMessengerPhoto(threadId: string, userId: string, file: File) {
  const uploadId = crypto.randomUUID();
  const path = 'uploads/' + userId + '/' + uploadId;
  const bucket = createClient().storage.from(MESSENGER_IMAGE_BUCKET);
  try {
    const { error } = await bucket.upload(path, file, { contentType: file.type });
    if (error) return { success: false, error: 'The Messenger photo could not be uploaded.' } as const;
  } catch {
    return { success: false, error: 'The Messenger photo could not be uploaded.' } as const;
  }

  try {
    const result = await sendMessengerPhotoAction({ threadId, uploadId });
    if (result.success) return result;
    await bucket.remove([path]).catch(() => undefined);
    return result;
  } catch {
    await bucket.remove([path]).catch(() => undefined);
    return { success: false, error: 'Messenger did not confirm delivery. Check the conversation before resending.' } as const;
  }
}
