'use client';

type FaceApi = typeof import('@vladmandic/face-api');
let detector: Promise<FaceApi> | undefined;
let models: Promise<FaceApi> | undefined;

function loadDetector() {
  detector ??= import('@vladmandic/face-api').then(async (api) => {
    await api.nets.tinyFaceDetector.loadFromUri('/api/checkout/face');
    return api;
  }).catch((error: unknown) => {
    detector = undefined;
    throw error;
  });
  return detector;
}

export async function detectCheckoutFrameFaces(canvas: HTMLCanvasElement) {
  const api = await loadDetector();
  return api.detectAllFaces(canvas, new api.TinyFaceDetectorOptions({ inputSize: 320 }));
}

function loadModels() {
  models ??= loadDetector().then(async (api) => {
    const path = '/api/checkout/face';
    await Promise.all([
      api.nets.faceLandmark68TinyNet.loadFromUri(path),
      api.nets.faceRecognitionNet.loadFromUri(path),
    ]);
    return api;
  }).catch((error: unknown) => {
    models = undefined;
    throw error;
  });
  return models;
}

async function readFace(api: FaceApi, photo: File) {
  const bitmap = await createImageBitmap(photo);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const faces = await api.detectAllFaces(canvas, new api.TinyFaceDetectorOptions({ inputSize: 416 }))
      .withFaceLandmarks(true)
      .withFaceDescriptors();
    return faces.length === 1 ? faces[0].descriptor : null;
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function compareCheckoutFaces(ids: File[], selfie: File, signal: AbortSignal) {
  const api = await loadModels();
  signal.throwIfAborted();
  const live = await readFace(api, selfie);
  if (!live) return null;

  for (const id of ids) {
    signal.throwIfAborted();
    const portrait = await readFace(api, id).catch(() => null);
    if (!portrait) continue;
    const dot = live.reduce((total, value, i) => total + value * portrait[i], 0);
    const magnitude = Math.hypot(...live) * Math.hypot(...portrait);
    return magnitude > 0 ? Math.round(100 * Math.max(0, Math.min(1, dot / magnitude))) : null;
  }
  return null;
}
