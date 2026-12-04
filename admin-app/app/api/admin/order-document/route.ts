import { z } from 'zod';
import { getAuthContext } from '@/data/auth/guards';
import { hasPermission, isStaff, PERMISSIONS } from '@/lib/permissions';

const previewQuery = z.object({ id: z.uuid(), uploadedAt: z.iso.datetime({ offset: true }) });
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

export async function GET(request: Request) {
  const unavailable = () => new Response(null, { status: 404, headers: privateHeaders });
  const context = await getAuthContext();
  if (!context || !isStaff(context.profile) || !hasPermission(context.profile, PERMISSIONS.ordersRead)) {
    return unavailable();
  }

  const params = previewQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success) return unavailable();

  try {
    const { data: document, error } = await context.supabase.from('order_documents')
      .select('object_path, content_type').eq('id', params.data.id).eq('created_at', params.data.uploadedAt).maybeSingle();
    if (error || !document || !imageTypes.has(document.content_type)) return unavailable();

    const { data, error: downloadError } = await context.supabase.storage
      .from('njet-order-documents').download(document.object_path);
    if (downloadError || !data) return unavailable();
    return new Response(data, { headers: { ...privateHeaders, 'Content-Type': document.content_type } });
  } catch {
    return unavailable();
  }
}
