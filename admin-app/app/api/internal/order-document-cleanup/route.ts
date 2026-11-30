import { timingSafeEqual } from 'node:crypto';
import { purgeOrderDocuments } from '@/data/commerce/order-document-cleanup';

export const maxDuration = 30;

export async function POST(request: Request) {
  const secret = process.env.ORDER_DOCUMENT_CLEANUP_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const expected = Buffer.from('Bearer ' + secret);
  const provided = Buffer.from(request.headers.get('authorization') ?? '');
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response(null, { status: 401 });
  }
  return new Response(null, { status: await purgeOrderDocuments() ? 204 : 502 });
}
