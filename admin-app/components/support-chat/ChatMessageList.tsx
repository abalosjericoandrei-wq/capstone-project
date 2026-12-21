'use client';

import { MESSENGER_PHOTO_BODY } from "@/lib/support-chat/messenger-images";
import { useEffect, useRef, useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/Avatar';
import { ChatMessageImages } from '@/components/support-chat/ChatMessageImages';
import { MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { UnsendMessageDialog, type UnsendScope } from '@/components/support-chat/UnsendMessageDialog';
import { useMessageScroll } from './useMessageScroll';
import type { SupportChatMessage } from '@/types/support-chat';

interface ChatMessageListProps {
  messages: SupportChatMessage[];
  showStaffAvatars?: boolean;
  mode: 'customer' | 'staff';
  userId: string | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  readOnly?: boolean;
  onDelete: (messageId: string, scope: UnsendScope) => void;
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', dateStyle: 'short' });
const dayLabel = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' });
const messageTime = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', timeStyle: 'short' });

function relativeAge(value: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(value).toLocaleDateString();
}

export function ChatMessageList({
  messages,
  showStaffAvatars = false,
  mode,
  userId,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  onDelete,
  readOnly = false,
}: ChatMessageListProps) {
  const [now, setNow] = useState(() => Date.now());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [shownTimestampId, setShownTimestampId] = useState<string | null>(null);
  const [unsendTarget, setUnsendTarget] = useState<{ id: string; canUnsendForEveryone: boolean; messenger: boolean } | null>(null);
  const [unsendScope, setUnsendScope] = useState<UnsendScope>('for_everyone');
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTriggered = useRef(false);
  const { list, history, onScroll, rememberAnchor, hasNewMessages, scrollToLatest } = useMessageScroll(messages[0]?.id, messages.at(-1)?.id, loadingOlder);
  const staff = mode === 'staff';
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
  }, []);

  const clearHoldTimer = () => {
    if (!holdTimer.current) return;
    clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const beginHold = (messageId: string, pointerType: string) => {
    holdTriggered.current = false;
    if (readOnly || pointerType !== 'touch') return;
    clearHoldTimer();
    holdTimer.current = setTimeout(() => {
      holdTriggered.current = true;
      setOpenMenuId(messageId);
    }, 500);
  };

  const showUnsendDialog = (message: SupportChatMessage, mine: boolean) => {
    const canUnsendForEveryone = mine && !message.deleted_at && (!message.external_message_id || mode === 'staff');
    setUnsendScope(canUnsendForEveryone ? 'for_everyone' : 'for_you');
    setUnsendTarget({ id: message.id, canUnsendForEveryone, messenger: Boolean(message.external_message_id) });
  };

  const confirmUnsend = () => {
    if (readOnly || !unsendTarget) return;
    onDelete(unsendTarget.id, unsendScope);
    setUnsendTarget(null);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={list} onScroll={onScroll} aria-label="Message history" tabIndex={0}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain px-3 py-3 [overflow-anchor:none] sm:px-5">
      {hasOlder && (
        <Button variant={null} size={null}
          type="button"
          onClick={() => { rememberAnchor(); onLoadOlder(); }}
          disabled={loadingOlder}
          className="mx-auto mb-4 min-h-10 rounded-full border px-4 text-sm font-medium text-muted-foreground hover:bg-accent disabled:opacity-60"
        >
          {loadingOlder ? 'Loading…' : 'Load earlier messages'}
        </Button>
      )}
      {messages.length === 0 ? (
        <div className="m-auto max-w-xs py-12 text-center">
          <p className="font-medium">{staff ? 'No messages yet' : 'Your conversation starts here.'}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {staff ? (readOnly ? 'Message history will appear here.' : 'Send a message to start the conversation.') : 'Send a message and our team will get back to you.'}
          </p>
        </div>
      ) : (
        <ol ref={history} className="mt-auto shrink-0 space-y-1" aria-live="polite">
          {messages.map((message, index) => {
            const mine =
              mode === 'customer'
                ? message.sender_role === 'customer'
                : message.sender_role === 'staff' &&
                  message.sender_user_id === userId;
            const outbound = staff && !showStaffAvatars ? message.sender_role === 'staff' : mine;
            const imageCount = mode === "staff" && !message.deleted_at ? (message.image_paths?.length ?? 0) : 0;
            const body = message.body?.trim() ?? '';
            const showBody = imageCount === 0 || (body && body !== MESSENGER_PHOTO_BODY && body !== '\u{1F4F7} Photo');
            const previous = messages[index - 1];
            const showDate = !previous || dayKey.format(new Date(previous.created_at)) !== dayKey.format(new Date(message.created_at));
            const showSenderLabel = showDate || previous?.sender_role !== message.sender_role ||
              previous?.sender_user_id !== message.sender_user_id || previous?.sender_name !== message.sender_name;
            const menu = !readOnly && !message.deleted_at && (
              <DropdownMenu
                open={openMenuId === message.id}
                onOpenChange={(open) => setOpenMenuId(open ? message.id : null)}
              >
                <DropdownMenuTrigger asChild>
                  <Button variant={null} size={null}
                    type="button"
                    aria-label="More message actions"
                    title="More message actions"
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-opacity hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:pointer-fine:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 data-[state=open]:opacity-100"
                  >
                    <MoreVertical className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align={outbound ? 'end' : 'start'} sideOffset={4}>
                  <DropdownMenuItem className="min-h-11" onSelect={() => showUnsendDialog(message, mine)}>
                    Unsend
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            );

            return (
              <li
                key={message.id}
                data-message-id={message.id}
                className={`flex flex-col ${showSenderLabel ? "pt-3" : ""}`}
              >
                {showDate && (
                  <p className="mb-3 self-center rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground">
                    <time dateTime={message.created_at} title={new Date(message.created_at).toLocaleString()}>
                      {dayLabel.format(new Date(message.created_at))}
                    </time>
                  </p>
                )}
                <div className={`flex ${outbound ? 'justify-end' : 'justify-start'}`}>
                  <article className="group min-w-0 max-w-[85%] sm:max-w-[78%]">
                    {showSenderLabel && (
                      <p className={`mb-1 flex items-center gap-1.5 px-1 text-xs font-medium ${outbound ? 'justify-end text-muted-foreground' : 'text-muted-foreground'}`}>
                        {showStaffAvatars && (
                          <Avatar className="size-5 border-0">
                            <AvatarImage src={message.sender_avatar_url ?? undefined} alt="" />
                            <AvatarFallback className="text-[10px]">{message.sender_name.slice(0, 1).toUpperCase()}</AvatarFallback>
                          </Avatar>
                        )}
                        <span className="min-w-0 truncate">{staff ? message.sender_name : mine ? 'You' : message.sender_name}</span>
                      </p>
                    )}
                    <div className={`flex items-center gap-1 ${outbound ? 'justify-end' : 'justify-start'}`}>
                      {outbound && menu}
                      <div className={imageCount > 0 ? 'min-w-0 rounded-2xl border bg-card p-2' : 'min-w-0'}>
                      {imageCount > 0 && <ChatMessageImages messageId={message.id} count={imageCount} />}
                      {showBody && <Button variant={null} size={null}
                        type="button"
                        aria-label={shownTimestampId === message.id ? 'Hide message timestamp' : 'Show message timestamp'}
                        aria-expanded={shownTimestampId === message.id}
                        onPointerDown={(event) => { if (!message.deleted_at) beginHold(message.id, event.pointerType); }}
                        onPointerUp={clearHoldTimer}
                        onPointerCancel={clearHoldTimer}
                        onPointerMove={clearHoldTimer}
                        onClick={() => {
                          if (holdTriggered.current) {
                            holdTriggered.current = false;
                            return;
                          }
                          setShownTimestampId((current) => current === message.id ? null : message.id);
                        }}
                        onContextMenu={(event) => {
                          if (!readOnly && !message.deleted_at && window.matchMedia('(max-width: 1023px)').matches) {
                            event.preventDefault();
                            setOpenMenuId(message.id);
                          }
                        }}
                        className={`block w-fit min-w-0 max-w-full select-none whitespace-normal rounded-xl px-3 py-2 text-left font-normal ${outbound ? 'rounded-br-sm bg-accent text-accent-foreground' : 'rounded-bl-sm border bg-muted text-foreground'}`}
                      >
                        {message.deleted_at ? (
                          <span className="block text-sm italic opacity-75">Message deleted</span>
                        ) : (
                          <span className="block whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-5">
                            {message.body}
                          </span>
                        )}
                      </Button>}
                      </div>
                      {!outbound && menu}
                    </div>
                    {(staff || shownTimestampId === message.id) && (
                      <div className={`mt-1 px-1 text-[11px] text-muted-foreground ${outbound ? 'text-right' : ''}`}>
                        <time dateTime={message.created_at} title={new Date(message.created_at).toLocaleString()}>
                          {messageTime.format(new Date(message.created_at))}
                          {shownTimestampId === message.id && ` \u00B7 ${relativeAge(message.created_at, now)}`}
                        </time>
                      </div>
                    )}
                  </article>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      </div>
      {hasNewMessages && <Button type="button" size="sm" variant="outline"
        className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-card" onClick={scrollToLatest}>
        New messages
      </Button>}
      <UnsendMessageDialog
        open={!readOnly && unsendTarget !== null}
        canUnsendForEveryone={unsendTarget?.canUnsendForEveryone ?? false}
        messenger={unsendTarget?.messenger ?? false}
        scope={unsendScope}
        onScopeChange={setUnsendScope}
        onConfirm={confirmUnsend}
        onClose={() => setUnsendTarget(null)}
      />
    </div>
  );
}
