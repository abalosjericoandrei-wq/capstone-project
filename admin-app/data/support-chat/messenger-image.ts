import { MESSENGER_MAX_IMAGE_BYTES } from '../../lib/support-chat/messenger-images.ts';
import sharp from 'sharp';

export function messengerImageUrl(input: string, base?: URL): URL | null {
  try {
    const url = new URL(input, base);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (host === 'lookaside.facebook.com'
      || host === 'fbcdn.net' || host.endsWith('.fbcdn.net')
      || host === 'fbsbx.com' || host.endsWith('.fbsbx.com')) return url;
  } catch {
    return null;
  }
  return null;
}

export async function normalizeMessengerImage(bytes: Uint8Array): Promise<Buffer | null> {
  if (!bytes.byteLength || bytes.byteLength > MESSENGER_MAX_IMAGE_BYTES) return null;
  try {
    const image = sharp(bytes, { limitInputPixels: 25_000_000, failOn: 'error' });
    const { format } = await image.metadata();
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return null;
    const jpg = await image.rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' }).jpeg({ quality: 86 }).toBuffer();
    return jpg.byteLength <= MESSENGER_MAX_IMAGE_BYTES ? jpg : null;
  } catch {
    return null;
  }
}

async function readImageBytes(response: Response): Promise<Buffer | null> {
  if (!response.body) return null;
  if (Number(response.headers.get('content-length')) > MESSENGER_MAX_IMAGE_BYTES) {
    await response.body.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.length;
      if (size > MESSENGER_MAX_IMAGE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

const pendingImages = new Map<string, Promise<Buffer | null>>();

export function downloadMessengerImage(input: string): Promise<Buffer | null> {
  const pending = pendingImages.get(input);
  if (pending) return pending;
  const download = fetchMessengerImage(input).finally(() => pendingImages.delete(input));
  pendingImages.set(input, download);
  return download;
}

async function fetchMessengerImage(input: string): Promise<Buffer | null> {
  let url = messengerImageUrl(input);
  const signal = AbortSignal.timeout(6000);
  for (let hop = 0; url && hop < 3; hop += 1) {
    const response = await fetch(url, { redirect: 'manual', cache: 'no-store', signal });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      url = location ? messengerImageUrl(location, url) : null;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429 || response.status >= 500) throw new Error('Messenger attachment download failed.');
      return null;
    }
    const bytes = await readImageBytes(response);
    return bytes ? normalizeMessengerImage(bytes) : null;
  }
  return null;
}
