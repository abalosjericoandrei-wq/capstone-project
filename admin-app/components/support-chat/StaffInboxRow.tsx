import { Pin } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConversationAvatar } from './ConversationAvatar';
import type { SupportChatThread } from '@/types/support-chat';

const timestamp = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function StaffInboxRow({ thread, active, onSelect }: {
  thread: SupportChatThread;
  active: boolean;
  onSelect: () => void;
}) {
  const internal = thread.channel === 'staff_group';
  const source = thread.channel === 'messenger' ? 'Messenger'
    : thread.customer_kind === 'account' ? 'Account customer' : 'Website guest';
  const latest = thread.last_message_deleted ? 'Message deleted' : thread.last_message_body;
  const prefix = thread.last_sender_role === 'staff' ? (thread.last_sender_name ?? 'Staff') + ': ' : '';

  return (
    <Button variant={null} size={null} type="button" onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      className={`flex w-full min-w-0 items-center justify-start gap-2.5 rounded-lg border-l-2 px-2.5 py-2 text-left font-normal focus-visible:ring-inset ${active
        ? 'border-primary bg-accent text-accent-foreground' : 'border-transparent hover:bg-muted'}`}>
      <ConversationAvatar name={thread.customer_name} internal={internal} />
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={`truncate text-sm ${thread.is_unread || active ? 'font-semibold' : 'font-medium'}`}>{thread.customer_name}</span>
          {internal ? <Pin className="size-3 shrink-0 text-primary" aria-label="Pinned" />
            : thread.is_unread && <span role="img" aria-label="Unread" className="size-2 shrink-0 rounded-full bg-primary" />}
          {(!internal || thread.last_sender_role) && (
            <time className="ml-auto shrink-0 text-[11px] text-muted-foreground" dateTime={thread.last_message_at}>
              {timestamp.format(new Date(thread.last_message_at))}
            </time>
          )}
        </span>
        <span className={`block truncate text-xs ${thread.is_unread ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
          {latest ? prefix + latest : 'No messages yet'}
        </span>
        <span className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span className="truncate">{internal ? 'Internal staff chat' : source}</span>
          {!internal && <span className="shrink-0 capitalize">{thread.status}</span>}
        </span>
      </span>
    </Button>
  );
}
