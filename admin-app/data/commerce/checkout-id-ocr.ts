'use client';

import type { QueryClient } from '@tanstack/react-query';
import { resolveCheckoutIdAddress } from './checkout-id-address';
import {
  philippineBarangaysQueryOptions,
  philippineCitiesQueryOptions,
  philippineMunicipalitiesQueryOptions,
  philippineProvincesQueryOptions,
} from '@/data/philippine-locations-client';

async function scanImage(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(Math.max(1, 1500 / bitmap.width), 2800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!context) throw new Error('Image canvas unavailable.');
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = image.data;
    const histogram = new Uint32Array(256);
    for (let i = 0; i < pixels.length; i += 4) {
      const gray = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
      histogram[gray]++;
      pixels[i] = gray;
    }

    const clip = pixels.length / 4 * 0.04;
    let low = 0, high = 255, dark = 0, bright = 0;
    while (low < 255 && dark + histogram[low] < clip) dark += histogram[low++];
    while (high > 0 && bright + histogram[high] < clip) bright += histogram[high--];
    const range = Math.max(80, high - low);
    const midpoint = (low + high) / 2;
    for (let i = 0; i < pixels.length; i += 4) {
      const gray = 128 + (pixels[i] - midpoint) * 255 / range;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
    }
    context.putImageData(image, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function scanCheckoutIdAddress(files: File[], queryClient: QueryClient, cancellation: AbortSignal) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const signal = AbortSignal.any([cancellation, AbortSignal.timeout(75000)]);
  signal.throwIfAborted();
  const assets = '/api/checkout/ocr';
  let bestAddress: Awaited<ReturnType<typeof resolveCheckoutIdAddress>> = null;
  let bestScore = 0;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let stop: (() => void) | undefined;
  const interrupted = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
  });

  async function scan() {
    worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: assets + '/worker.min.js',
      corePath: assets,
      langPath: assets,
      workerBlobURL: false,
      errorHandler: () => {}, // Job errors are handled by the awaited calls.
    });
    if (signal.aborted) {
      await worker.terminate();
      signal.throwIfAborted();
    }
    for (const file of files) {
      signal.throwIfAborted();
      const image = await scanImage(file).catch(() => null);
      if (!image) continue;
      try {
        for (const mode of [PSM.SPARSE_TEXT, PSM.AUTO]) {
          signal.throwIfAborted();
          await worker.setParameters({ tessedit_pageseg_mode: mode });
          const { data } = await worker.recognize(image, { rotateAuto: true });
          signal.throwIfAborted();
          if (process.env.NODE_ENV === 'development') console.debug('[Checkout ID OCR]', data.text);
          const address = await resolveCheckoutIdAddress(data.text, {
            provinces: () => queryClient.fetchQuery(philippineProvincesQueryOptions()),
            cities: (code) => queryClient.fetchQuery(philippineCitiesQueryOptions(code)),
            barangays: (code) => queryClient.fetchQuery(philippineBarangaysQueryOptions(code)),
            municipalities: () => queryClient.fetchQuery(philippineMunicipalitiesQueryOptions()).catch(() => []),
          });
          if (!address) continue;
          const score = (address.addressLine1 ? 2 : 0) + (address.cityCode ? 2 : 0)
            + (address.barangayCode ? 2 : 0) + (address.postalCode ? 1 : 0) + 1;
          if (score > bestScore) {
            bestAddress = address;
            bestScore = score;
          }
          if (address.addressLine1 && address.cityCode && address.barangayCode) break;
        }
      } finally {
        image.width = image.height = 0;
      }
    }
    return bestAddress;
  }

  try {
    return await Promise.race([scan(), interrupted]);
  } catch (error) {
    if (!cancellation.aborted && bestAddress) return bestAddress;
    throw error;
  } finally {
    if (stop) signal.removeEventListener('abort', stop);
    await worker?.terminate();
  }
}
