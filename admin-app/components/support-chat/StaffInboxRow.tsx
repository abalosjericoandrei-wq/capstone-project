import { Pin } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { SupportChatThread } from '@/types/support-chat';

export function StaffInboxRow({ thread, active, onSelect }: {
  thread: SupportChatThread;
  active: boolean;
  onSelect: () => void;
}) {
  const internal = thread.channel === 'staff_group';
  const source = thread.channel === 'messenger' ? 'Messenger'
    : thread.customer_kind === 'account' ? 'Account customer' : 'Guest';
  const latest = thread.last_message_deleted ? 'Message deleted' : thread.last_message_body;
  const prefix = thread.last_sender_role === 'staff'
    ? internal ? (thread.last_sender_name ?? 'Staff') + ': ' : 'You: '
    : '';

  return (
    <Button variant={null} size={null} type="button" onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      className={`block min-h-11 w-full rounded-lg px-2.5 py-1.5 text-left font-normal ${active ? 'bg-primary/10' : internal ? 'bg-muted/60 hover:bg-muted' : 'hover:bg-muted'}`}>
      <span className="flex min-w-0 items-center gap-1.5">
        {internal ? <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          : thread.is_unread && <span role="img" aria-label="Unread" className="size-2 shrink-0 rounded-full bg-primary" />}
        <span className="truncate text-sm font-semibold">{thread.customer_name}</span>
        <span className={internal ? 'shrink-0 rounded bg-primary/10 px-1 text-[9px] font-semibold text-primary' : 'min-w-0 truncate text-[11px] text-muted-foreground'}>
          {internal ? 'INTERNAL' : '· ' + source}
        </span>
        {(!internal || thread.last_sender_role) && (
          <time className="ml-auto shrink-0 text-[11px] text-muted-foreground" dateTime={thread.last_message_at}>
            {new Date(thread.last_message_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
          </time>
        )}
      </span>
      <span className="mt-0.5 flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-muted-foreground">{latest ? prefix + latest : 'No messages yet'}</span>
        {!internal && (
          <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${thread.status === 'open' ? 'bg-success/15 text-foreground' : 'bg-muted text-muted-foreground'}`}>
            {thread.status}
          </span>
        )}
      </span>
    </Button>
  );
}