import 'server-only';

import { isMessengerEnabled } from '@/data/support-chat/messenger-setting';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createServiceClient } from '@/data/supabase/service';
import { downloadMessengerImage, normalizeMessengerImage } from '@/data/support-chat/messenger-image';
import type { MessengerEvent } from '@/lib/support-chat/messenger-event';
import {
  MESSENGER_IMAGE_BUCKET,
  MESSENGER_IMAGE_ERROR,
  MESSENGER_MAX_IMAGE_BYTES,
  MESSENGER_PHOTO_BODY,
} from '@/lib/support-chat/messenger-images';
import type { Database } from '@/types/database';

const graph = 'https://graph.facebook.com/v21.0/';
const fallbackName = 'Messenger customer';
type ServiceClient = ReturnType<typeof createServiceClient>;
type StoreMessage = Database['public']['Functions']['support_chat_store_messenger_message']['Args'];

function graphUrl(path: string, token: string) {
  const url = new URL(path, graph);
  url.searchParams.set('access_token', token);
  return url;
}

async function fetchProfile(psid: string) {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  if (!token) return null;
  try {
    const url = graphUrl(encodeURIComponent(psid), token);
    url.searchParams.set('fields', 'first_name,last_name,profile_pic');
    const response = await fetch(url, { signal: AbortSignal.timeout(3000), cache: 'no-store' });
    if (!response.ok) return null;
    const profile = z.object({
      first_name: z.string().optional(),
      last_name: z.string().optional(),
      profile_pic: z.url({ protocol: /^https$/ }).optional(),
    }).safeParse(await response.json());
    return profile.success ? profile.data : null;
  } catch {
    return null;
  }
}

async function removeImages(supabase: ServiceClient, paths: string[]) {
  if (!paths.length) return;
  try {
    const { error } = await supabase.storage.from(MESSENGER_IMAGE_BUCKET).remove(paths);
    if (error) throw error;
  } catch {
    console.warn('Unused Messenger image cleanup failed.');
  }
}

export async function deleteMessengerImages(paths: string[]) {
  if (!paths.length) return;
  try {
    await removeImages(createServiceClient(), paths);
  } catch {
    console.warn('Deleted Messenger image cleanup failed.');
  }
}

async function storeMessage(supabase: ServiceClient, args: StoreMessage) {
  const { data, error } = await supabase.rpc('support_chat_store_messenger_message', args).single();
  if (error || !data) {
    if (!await isMessengerEnabled()) {
      await removeImages(supabase,args.p_image_paths);
      return null;
    }
    throw error ?? new Error('Messenger message could not be recorded.');
  }
  await removeImages(supabase, args.p_image_paths.filter((path) => !data.image_paths.includes(path)));
  return data.message_id;
}

async function archiveImages(supabase: ServiceClient, mid: string, urls: string[]) {
  if (!urls.length) return [];
  const prefix = 'received/' + createHash('sha256').update(mid).digest('hex') + '-' + randomUUID();
  const paths: string[] = [];
  const bucket = supabase.storage.from(MESSENGER_IMAGE_BUCKET);
  for (let start = 0; start < urls.length; start += 4) {
    const batch = await Promise.all(urls.slice(start, start + 4).map(async (url, index) => {
      const path = prefix + '-' + (start + index) + '.jpg';
      const image = await downloadMessengerImage(url);
      if (!image) return null;
      const { error } = await bucket.upload(path, image, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      return path;
    }));
    paths.push(...batch.filter((path) => path !== null));
  }
  return paths;
}

export async function receiveMessengerMessage(message: MessengerEvent) {
  if (!await isMessengerEnabled()) return;
  const supabase = createServiceClient();
  const { data: seen, error: lookupError } = await supabase
    .from('support_chat_messages').select('image_paths').eq('external_message_id', message.mid).maybeSingle();
  if (lookupError) throw lookupError;
  if (seen && (!message.imageUrls.length || seen.image_paths.length)) return;

  const { data: existing, error: threadError } = await supabase
    .from('support_chat_threads').select('customer_name').eq('messenger_psid', message.psid).maybeSingle();
  if (threadError) throw threadError;

  const [profile, paths] = await Promise.all([
    !existing || existing.customer_name === fallbackName ? fetchProfile(message.psid) : null,
    archiveImages(supabase, message.mid, message.imageUrls),
  ]);
  if (seen && !paths.length) return;
  const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
  await storeMessage(supabase, {
    p_psid: message.psid, p_mid: message.mid,
    p_body: message.text || (paths.length ? MESSENGER_PHOTO_BODY : 'Photo unavailable'),
    p_name: name.slice(0, 120) || fallbackName,
    p_avatar: profile?.profile_pic ?? null,
    p_sender_role: message.senderRole,
    p_image_paths: paths,
  });
}

type MessengerThread = { id: string; messenger_psid: string | null };
type Staff = { id: string; full_name: string | null };
type MessengerReply = { text: string } | {
  attachment: { type: 'image'; payload: { url: string; is_reusable: true } };
};

async function deliverMessengerReply(
  supabase: ServiceClient,
  thread: MessengerThread,
  staff: Staff,
  token: string,
  message: MessengerReply,
  body: string,
  imagePaths: string[],
) {
  if (!thread.messenger_psid) {
    await removeImages(supabase, imagePaths);
    return { success: false, error: 'Messenger sending is not configured.' } as const;
  }
  if (!await isMessengerEnabled()) {
    await removeImages(supabase,imagePaths);
    return { success:false,error:'Facebook Messenger integration is disabled.' } as const;
  }
  let mid: string;
  try {
    const response = await fetch(graphUrl('me/messages', token), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: thread.messenger_psid },
        messaging_type: 'RESPONSE',
        message,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const payload = z.object({
      message_id: z.string().min(1).max(512).optional(),
      error: z.object({ code: z.number().optional(), error_subcode: z.number().optional() }).optional(),
    }).safeParse(await response.json());
    if (payload.success && payload.data.error?.error_subcode === 2018278) {
      await removeImages(supabase, imagePaths);
      return {
        success: false,
        error: 'The Messenger 24-hour reply window has closed. Wait for the customer to message again.',
      } as const;
    }
    if (!response.ok || !payload.success || payload.data.error || !payload.data.message_id) {
      if (response.status >= 500 || response.ok && !payload.success) {
        return { success: false, error: 'Messenger did not confirm delivery. Check Messenger before resending.' } as const;
      }
      await removeImages(supabase, imagePaths);
      return { success: false, error: 'Messenger rejected the reply. Check the Page connection and reply window.' } as const;
    }
    mid = payload.data.message_id;
  } catch {
    return { success: false, error: 'Messenger did not confirm delivery. Check Messenger before resending.' } as const;
  }

  try {
    const messageId = await storeMessage(supabase, {
      p_psid: thread.messenger_psid, p_mid: mid, p_body: body, p_name: fallbackName,
      p_avatar: null, p_sender_role: 'staff', p_image_paths: imagePaths,
      p_staff_id: staff.id, p_staff_name: staff.full_name?.trim().slice(0, 120) || 'Staff',
    });
    if (!messageId) throw new Error('Messenger integration paused after delivery.');
    return { success: true, data: { messageId } } as const;
  } catch {
    return { success: false, error: 'Messenger accepted the reply, but it could not be saved in the inbox. Do not resend it.' } as const;
  }
}

export async function sendMessengerReply(thread: MessengerThread, staff: Staff, body: string) {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  if (!token || !thread.messenger_psid) {
    return { success: false, error: 'Messenger sending is not configured.' } as const;
  }
  if (Array.from(body).length > 2000) {
    return { success: false, error: 'Messenger replies can contain up to 2,000 characters.' } as const;
  }
  return deliverMessengerReply(createServiceClient(), thread, staff, token, { text: body }, body, []);
}

export async function sendMessengerPhoto(thread: MessengerThread, staff: Staff, uploadPath: string) {
  const supabase = createServiceClient();
  const bucket = supabase.storage.from(MESSENGER_IMAGE_BUCKET);
  try {
    if (!await isMessengerEnabled()) return {success:false,error:'Facebook Messenger integration is disabled.'} as const;
    const token = process.env.META_PAGE_ACCESS_TOKEN;
    if (!token || !thread.messenger_psid) {
      return { success: false, error: 'Messenger sending is not configured.' } as const;
    }
    const { data: staged, error: downloadError } = await bucket.download(uploadPath);
    if (downloadError || !staged || staged.size > MESSENGER_MAX_IMAGE_BYTES) {
      return { success: false, error: MESSENGER_IMAGE_ERROR } as const;
    }
    const image = await normalizeMessengerImage(new Uint8Array(await staged.arrayBuffer()));
    if (!image) return { success: false, error: MESSENGER_IMAGE_ERROR } as const;
    const imagePath = 'sent/' + randomUUID() + '.jpg';
    const { error: uploadError } = await bucket.upload(imagePath, image, { contentType: 'image/jpeg' });
    if (uploadError) return { success: false, error: 'The Messenger photo could not be stored.' } as const;
    const { data: signed, error: signingError } = await bucket.createSignedUrl(imagePath, 600);
    if (signingError || !signed) {
      await removeImages(supabase, [imagePath]);
      return { success: false, error: 'The Messenger photo could not be shared.' } as const;
    }
    return await deliverMessengerReply(supabase, thread, staff, token, {
      attachment: { type: 'image', payload: { url: signed.signedUrl, is_reusable: true } },
    }, MESSENGER_PHOTO_BODY, [imagePath]);
  } finally {
    await removeImages(supabase, [uploadPath]);
  }
}
