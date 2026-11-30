import { z } from 'zod';

const psid = z.string().regex(/^\d{1,32}$/);
const eventSchema = z.object({
  sender: z.object({ id: psid }),
  recipient: z.object({ id: psid }).optional(),
  message: z.object({
    mid: z.string().min(1).max(512).refine((value) => !value.includes('\0')),
    text: z.string().trim().max(4000).refine((value) => !value.includes('\0')).optional(),
    is_echo: z.boolean().optional(),
    attachments: z.array(z.unknown()).optional(),
  }),
});
const imageSchema = z.object({
  type: z.literal('image'),
  payload: z.object({ url: z.string().min(1).max(4096) }),
});

export type MessengerEvent = {
  psid: string;
  mid: string;
  text: string;
  senderRole: 'customer' | 'staff';
  imageUrls: string[];
};

export function parseMessengerEvent(raw: unknown, pageId: string): MessengerEvent | null {
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { sender, recipient, message } = parsed.data;
  const echo = message.is_echo === true;
  if (echo ? sender.id !== pageId || !recipient || recipient.id === pageId
    : sender.id === pageId || (recipient && recipient.id !== pageId)) {
    return null;
  }
  const customerId = echo ? recipient?.id : sender.id;
  if (!customerId) return null;
  const images = (message.attachments ?? []).flatMap((attachment) => {
    const image = imageSchema.safeParse(attachment);
    return image.success ? [image.data.payload.url] : [];
  }).slice(0, 30);
  if (!message.text && !images.length) return null;
  return {
    psid: customerId,
    mid: message.mid,
    text: message.text ?? '',
    senderRole: echo ? 'staff' : 'customer',
    imageUrls: images,
  };
}
