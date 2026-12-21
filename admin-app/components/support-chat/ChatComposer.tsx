'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import Image from 'next/image';
import { ImagePlus, LoaderCircle, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { sendSupportChatMessageAction } from '@/data/actions/support-chat';
import { uploadAndSendMessengerPhoto } from '@/data/support-chat/messenger-photo-client';
import { MESSENGER_IMAGE_ERROR, MESSENGER_IMAGE_TYPES, MESSENGER_MAX_IMAGE_BYTES } from '@/lib/support-chat/messenger-images';

export function ChatComposer({ threadId, userId, canSendPhoto, enterToSend = false, onSent, onError }: {
  threadId: string;
  userId: string | null;
  canSendPhoto: boolean;
  enterToSend?: boolean;
  onSent: (messageId: string) => Promise<void>;
  onError: (error: string | null) => void;
}) {
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const input = textInput.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight + 2, 128) + 'px';
  }, [body]);
  const photoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!MESSENGER_IMAGE_TYPES.includes(file.type) || !file.size || file.size > MESSENGER_MAX_IMAGE_BYTES) {
      onError(MESSENGER_IMAGE_ERROR);
      return;
    }
    onError(null);
    setPhoto({ file, preview: URL.createObjectURL(file) });
  }

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if ((!body.trim() && !photo) || sending) return;
    setSending(true);
    onError(null);
    try {
      const result = photo && canSendPhoto && userId
        ? await uploadAndSendMessengerPhoto(threadId, userId, photo.file)
        : await sendSupportChatMessageAction({ threadId, body });
      if (!result.success) {
        onError(result.error);
      } else {
        if (photo) setPhoto(null);
        else setBody('');
        await onSent(result.data.messageId);
      }
    } catch {
      onError('Could not confirm the message. Check the conversation before retrying.');
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      (!body.trim() && !photo) ||
      sending ||
      (!enterToSend && !window.matchMedia('(min-width: 1024px)').matches)
    ) {
      return;
    }

    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <>
      {photo && (
        <div className="flex shrink-0 items-center gap-3 border-t px-3 pt-3 sm:px-4">
          <Image src={photo.preview} alt="Selected photo" width={64} height={64} unoptimized className="size-14 rounded-lg bg-muted object-cover" />
          <div className="min-w-0 flex-1 text-xs text-muted-foreground">
            <p className="truncate font-medium text-foreground">{photo.file.name}</p>
            <p>Photo sends separately from your text.</p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Remove photo" disabled={sending} onClick={() => setPhoto(null)}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
      <form onSubmit={send} className="flex shrink-0 items-end gap-2 border-t bg-card/60 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-4 sm:pt-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        {canSendPhoto && (
          <>
            <Input ref={photoInput} containerClassName="hidden" type="file" accept={MESSENGER_IMAGE_TYPES.join(",")}
              aria-label="Choose Messenger photo" onChange={selectPhoto} disabled={sending} />
            <Button type="button" variant="outline" size="icon" aria-label="Attach photo" title="Attach photo"
              disabled={sending} className="size-11 shrink-0 rounded-xl" onClick={() => photoInput.current?.click()}>
              <ImagePlus className="size-4" aria-hidden="true" />
            </Button>
          </>
        )}
        <label className="sr-only" htmlFor={`chat-message-${threadId}`}>Write a message</label>
        <Textarea ref={textInput} containerClassName="min-w-0 flex-1"
          id={`chat-message-${threadId}`}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={handleComposerKeyDown}
          maxLength={4000}
          rows={1}
          placeholder="Write a message…"
          className="max-h-32 min-h-11! resize-none rounded-xl! bg-background! py-2.5!"
        />
        <Button size={null}
          type="submit"
          disabled={sending || (!body.trim() && !photo)}
          className="min-h-11 shrink-0 gap-2 rounded-xl px-3"
          aria-label={photo ? "Send photo" : "Send message"}
        >
          {sending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
          <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
        </Button>
      </form>
    </>
  );
}
