'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { checkoutFaceInFrame, checkoutFrameSharpness } from '@/lib/checkout-camera-frame';

function drawGuide(frame: HTMLVideoElement, outline: HTMLDivElement, canvas: HTMLCanvasElement, maxSize: number) {
  const view = frame.getBoundingClientRect();
  const crop = outline.getBoundingClientRect();
  if (!frame.videoWidth || !frame.videoHeight || !view.width || !view.height || !crop.width || !crop.height) return null;

  const scale = Math.max(view.width / frame.videoWidth, view.height / frame.videoHeight);
  const width = Math.min(frame.videoWidth, crop.width / scale);
  const height = Math.min(frame.videoHeight, crop.height / scale);
  const resize = Math.min(1, maxSize / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * resize));
  const targetHeight = Math.max(1, Math.round(height * resize));
  if (canvas.width !== targetWidth) canvas.width = targetWidth;
  if (canvas.height !== targetHeight) canvas.height = targetHeight;
  const context = canvas.getContext('2d', { willReadFrequently: maxSize < 400 });
  if (!context) return null;
  context.drawImage(frame, (frame.videoWidth - width) / 2, (frame.videoHeight - height) / 2,
    width, height, 0, 0, canvas.width, canvas.height);
  return context;
}

const guideCorners = [
  'left-0 top-0 rounded-tl-lg border-l-4 border-t-4',
  'right-0 top-0 rounded-tr-lg border-r-4 border-t-4',
  'bottom-0 left-0 rounded-bl-lg border-b-4 border-l-4',
  'bottom-0 right-0 rounded-br-lg border-b-4 border-r-4',
];

export function CheckoutCameraCapture({ mode, onCapture, onClose }: {
  mode: 'id' | 'selfie';
  onCapture: (file: File) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const captureLocked = useRef(false);
  const [aligned, setAligned] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');
  const selfie = mode === 'selfie';
  const instruction = selfie ? 'Center your face in the circle.' : 'Align your ID inside the frame.';

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | undefined;
    active.current = true;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: selfie ? 'user' : 'environment' }, width: { ideal: 1600 } },
        });
        if (cancelled || !video.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
      } catch {
        stream?.getTracks().forEach((track) => track.stop());
        if (!cancelled) setError('Camera unavailable. Allow camera access in your browser and try again.');
      }
    }

    queueMicrotask(() => {
      if (!cancelled) void start();
    });
    return () => {
      cancelled = true;
      active.current = false;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [selfie]);

  function capture() {
    if (!video.current || !guide.current || captureLocked.current) return;
    const canvas = document.createElement('canvas');
    if (!drawGuide(video.current, guide.current, canvas, 1600)) return;
    captureLocked.current = true;
    setCapturing(true);
    canvas.toBlob((blob) => {
      if (!active.current) return;
      if (blob) {
        onCapture(new File([blob], selfie ? 'checkout-selfie.jpg' : 'checkout-id.jpg', { type: 'image/jpeg' }));
      } else {
        captureLocked.current = false;
        setCapturing(false);
        setError('Could not capture the frame. Close and reopen the camera to try again.');
      }
    }, 'image/jpeg', 0.92);
  }

  const autoCapture = useEffectEvent(capture);

  useEffect(() => {
    if (!ready || error) return;
    const canvas = document.createElement('canvas');
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let steadySince: number | null = null;

    function reset(message: string) {
      steadySince = null;
      setAligned(false);
      setFeedback(message);
    }

    async function sample() {
      if (stopped || captureLocked.current) return;
      try {
        if (document.hidden || !video.current || video.current.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !guide.current) {
          reset(instruction);
          return;
        }
        const context = drawGuide(video.current, guide.current, canvas, 320);
        if (!context) return;
        if (checkoutFrameSharpness(context.getImageData(0, 0, canvas.width, canvas.height)) < 70) {
          reset('Too blurry — move closer or hold steady.');
          return;
        }

        const { detectCheckoutFrameFaces } = await import('@/data/commerce/checkout-face-comparison');
        if (stopped || captureLocked.current) return;
        const faces = await detectCheckoutFrameFaces(canvas);
        if (stopped || captureLocked.current) return;
        if (document.hidden) {
          reset(instruction);
          return;
        }
        if (faces.length !== 1 || !checkoutFaceInFrame(faces[0].box, canvas.width, canvas.height, selfie)) {
          reset(selfie ? 'Center one face in the circle.' : 'Keep the ID portrait visible inside the frame.');
          return;
        }

        steadySince ??= performance.now();
        if (performance.now() - steadySince >= 1500) {
          setAligned(true);
          setFeedback('Hold steady… Capturing');
          await new Promise((resolve) => setTimeout(resolve, 120));
          if (!stopped && !document.hidden) autoCapture();
        } else {
          setFeedback('Hold steady…');
        }
      } catch {
        if (!stopped && !captureLocked.current) {
          reset('Auto-capture unavailable. Use the Capture button.');
          stopped = true;
        }
      } finally {
        if (!stopped && !captureLocked.current) timer = setTimeout(() => void sample(), 400);
      }
    }

    function resetAfterVisibilityChange() {
      steadySince = null;
    }
    document.addEventListener('visibilitychange', resetAfterVisibilityChange);
    timer = setTimeout(() => void sample(), 400);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resetAfterVisibilityChange);
    };
  }, [error, instruction, ready, selfie]);

  return (
    <div className="space-y-2">
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : (
        <>
          <div className="relative mx-auto max-w-md overflow-hidden rounded-lg bg-black">
            <video ref={video} autoPlay muted playsInline onPlaying={() => setReady(true)}
              className={`aspect-[4/3] w-full object-cover ${selfie ? '-scale-x-100' : ''}`}
              aria-label={selfie ? 'Selfie camera preview' : 'ID camera preview'} />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
              <div ref={guide} className={`relative border-2 shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)] ${
                aligned ? 'border-emerald-400 text-emerald-400' : 'border-white text-white'
              } ${selfie ? 'aspect-square w-1/2 rounded-full' : 'aspect-[1.586/1] w-4/5 rounded-lg'}`}>
                {!selfie && guideCorners.map((corner) => (
                  <span key={corner} className={`absolute size-5 border-current ${corner}`} />
                ))}
              </div>
            </div>
          </div>
          <p role="status" className="mx-auto min-h-5 max-w-md text-sm text-muted-foreground">
            {feedback || instruction}
          </p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={capture} disabled={!ready || Boolean(error)} loading={capturing}>
          {selfie ? 'Capture selfie' : 'Capture ID'}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>Close camera</Button>
      </div>
    </div>
  );
}
