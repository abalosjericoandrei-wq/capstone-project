import { z } from 'zod';
import { AdminChatsView } from '@/components/support-chat/AdminChatsView';
import { requirePermission } from '@/data/auth/guards';
import { PERMISSIONS } from '@/lib/permissions';

export const metadata = { title: 'Customer chats' };

export default async function Page({ searchParams }: { searchParams: Promise<{ thread?: string }> }) {
  const { supabase } = await requirePermission(PERMISSIONS.supportChatManage, '/admin/chats');
  const id = z.uuid().safeParse((await searchParams).thread);
  const initialThread = id.success ? (await supabase.from('support_chat_threads')
    .select('id, channel, customer_kind, customer_name, guest_email, guest_phone, status')
    .eq('id', id.data).neq('channel', 'staff_group').maybeSingle()).data : null;
  return <AdminChatsView key={initialThread?.id ?? 'inbox'} initialThread={initialThread} />;
}
