import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { InboxCursor } from '@/data/support-chat/staff-inbox-client';
import type { SupportChatMessage, SupportChatThread } from '@/types/support-chat';
export function updateStaffChatPreview(
  client: QueryClient, scope: string[], selectedId: string,
  removed: SupportChatMessage, previous?: SupportChatMessage,
) {
  const preview = (message?: SupportChatMessage) => ({
    last_message_body: message?.body ?? null,
    last_message_deleted: Boolean(message?.deleted_at),
    last_sender_role: message?.sender_role ?? null,
    last_sender_name: message?.sender_name ?? null,
  });
  const patch = (from: typeof removed | undefined, to: typeof removed | undefined) => {
    const expected = preview(from);
    client.setQueriesData<InfiniteData<SupportChatThread[], InboxCursor>>(
      { queryKey: scope },
      (current) => current && ({
        ...current,
        pages: current.pages.map((page) => page.map((thread) =>
          thread.id === selectedId && thread.last_message_body === expected.last_message_body &&
            thread.last_sender_role === expected.last_sender_role && Boolean(thread.last_message_deleted) === expected.last_message_deleted
            ? { ...thread, ...preview(to) }
            : thread,
        )),
      }),
    );
  };
  patch(removed, previous);
  return () => {
    patch(previous, removed);
    void client.invalidateQueries({ queryKey: scope });
  };
}
