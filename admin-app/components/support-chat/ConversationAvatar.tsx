import { Avatar, AvatarFallback } from '@/components/ui/Avatar';
import { UsersRound } from 'lucide-react';

export function ConversationAvatar({ name, internal = false }: { name: string; internal?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <Avatar className="size-9 shrink-0" aria-hidden="true">
    <AvatarFallback className="bg-accent text-xs font-semibold text-accent-foreground">
      {internal ? <UsersRound className="size-4" /> : initials || '?'}
    </AvatarFallback>
  </Avatar>;
}
