import { z } from 'zod';
import { getAuthContext } from '@/data/auth/guards';
import { createServiceClient } from '@/data/supabase/service';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { MESSENGER_IMAGE_BUCKET } from '@/lib/support-chat/messenger-images';

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const imageQuery = z.object({ message: z.string().uuid(), image: z.string().regex(/^(?:[0-9]|[12][0-9])$/) });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const parsed = imageQuery.safeParse({ message: params.get('message'), image: params.get('image') });
  if (!parsed.success) return new Response(null, { status: 404, headers });

  const context = await getAuthContext();
  if (!context || !hasPermission(context.profile, PERMISSIONS.supportChatManage)) {
    return new Response(null, { status: 403, headers });
  }

  try {
    const { data: message, error } = await context.supabase.from('support_chat_messages')
      .select('image_paths').eq('id', parsed.data.message).is('deleted_at', null).maybeSingle();
    const path = message?.image_paths[Number(parsed.data.image)];
    if (error || !path) return new Response(null, { status: 404, headers });

    const { data, error: signingError } = await createServiceClient().storage
      .from(MESSENGER_IMAGE_BUCKET).createSignedUrl(path, 60);
    if (signingError || !data) return new Response(null, { status: 404, headers });
    return new Response(null, { status: 307, headers: { ...headers, Location: data.signedUrl } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
