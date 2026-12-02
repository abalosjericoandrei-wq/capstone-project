'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

type ReleasePhoto = {
  id: string;
  photoUrl: string;
  customer_name: string | null;
  model_name: string | null;
  branch_name: string | null;
  caption: string | null;
};

function ReleaseDetails({ release }: { release: ReleasePhoto }) {
  return (
    <div className="min-w-0 space-y-2 break-words">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {release.model_name && <span className="rounded-full bg-accent px-2.5 py-1 font-semibold text-foreground">{release.model_name}</span>}
        {release.branch_name && <span className="text-muted-foreground">{release.branch_name}</span>}
      </div>
      {release.customer_name && <p className="text-sm font-semibold">{release.customer_name}</p>}
      {release.caption && <p className="line-clamp-3 text-sm leading-5 text-muted-foreground">{release.caption}</p>}
    </div>
  );
}

export function CustomerReleaseGallery({ releases }: { releases: ReleasePhoto[] }) {
  const [selected, setSelected] = useState<ReleasePhoto | null>(null);
  const [slide, setSlide] = useState({ index: 0 });
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const thumbnailStripRef = useRef<HTMLUListElement>(null);
  const activeThumbnailRef = useRef<HTMLLIElement>(null);
  const count = releases.length;
  const activeIndex = count ? slide.index % count : 0;
  const activeRelease = releases[activeIndex];
  const paused = hovered || focused || Boolean(selected);

  useEffect(() => {
    if (count < 2 || paused) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    function schedule() {
      window.clearTimeout(timer);
      if (!reducedMotion.matches) {
        timer = window.setTimeout(() => setSlide({ index: (activeIndex + 1) % count }), 4500);
      }
    }
    schedule();
    reducedMotion.addEventListener('change', schedule);
    return () => {
      window.clearTimeout(timer);
      reducedMotion.removeEventListener('change', schedule);
    };
  }, [activeIndex, count, paused, slide]);

  useEffect(() => {
    const strip = thumbnailStripRef.current;
    const thumbnail = activeThumbnailRef.current;
    if (count <= 4 || !strip || !thumbnail) return;

    const viewport = strip.getBoundingClientRect();
    const item = thumbnail.getBoundingClientRect();
    const offset = item.left < viewport.left ? item.left - viewport.left - 6
      : item.right > viewport.right ? item.right - viewport.right + 6 : 0;
    if (offset === 0) return;

    strip.scrollTo({
      left: strip.scrollLeft + offset,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [activeIndex, count]);

  if (!activeRelease) return null;

  return (
    <section
      aria-labelledby="customer-release-title"
      className="min-w-0 lg:col-span-7"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <h3 id="customer-release-title" className="mb-4 text-xl font-semibold">Customer Releases Gallery</h3>
      <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
        <div className="relative aspect-[4/3] overflow-hidden bg-muted md:aspect-video">
          {releases.map((release, index) => (
            <div
              key={release.id}
              aria-hidden={index !== activeIndex}
              className={`absolute inset-0 transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${index === activeIndex ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
            >
              <Image src={release.photoUrl} alt={release.model_name ?? 'Customer release photo'} fill
                sizes="(min-width: 1280px) 720px, (min-width: 1024px) 58vw, 100vw" className="object-cover" />
            </div>
          ))}
          <Button type="button" variant={null} size={null} className="absolute inset-0 rounded-none focus-visible:ring-inset"
            onClick={() => setSelected(activeRelease)} aria-label={`Preview ${activeRelease.model_name ?? 'customer release'} photo`} />
          {count > 1 && (
            <div className="pointer-events-none absolute inset-x-2 top-1/2 z-10 flex -translate-y-1/2 justify-between sm:inset-x-3">
              <Button type="button" variant="outline" size="icon" aria-label="Previous release photo"
                className="pointer-events-auto rounded-full bg-card/90 shadow-sm"
                onClick={() => setSlide({ index: (activeIndex + count - 1) % count })}>
                <ChevronLeft className="size-5" aria-hidden="true" />
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="Next release photo"
                className="pointer-events-auto rounded-full bg-card/90 shadow-sm"
                onClick={() => setSlide({ index: (activeIndex + 1) % count })}>
                <ChevronRight className="size-5" aria-hidden="true" />
              </Button>
            </div>
          )}
          {count > 1 && (
            <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
              {activeIndex + 1} / {count}
            </span>
          )}
        </div>
        <div className="p-4" aria-live={paused ? 'polite' : 'off'}>
          <span className="sr-only">Photo {activeIndex + 1} of {count}</span>
          <div className="grid">
            {releases.map((release, index) => (
              <div
                key={release.id}
                aria-hidden={index !== activeIndex}
                className={`col-start-1 row-start-1 transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${index === activeIndex ? 'opacity-100' : 'pointer-events-none select-none opacity-0'}`}
              >
                <ReleaseDetails release={release} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <ul
        ref={thumbnailStripRef}
        aria-label="Release photo thumbnails"
        className={`mt-3 gap-2.5 sm:gap-3 ${count > 4 ? 'flex overflow-x-auto overscroll-x-contain scroll-smooth px-0.5 pb-1 pt-0.5 motion-reduce:scroll-auto' : 'grid grid-cols-4'}`}
      >
        {releases.map((release, index) => {
          const active = index === activeIndex;
          return (
            <li key={release.id} ref={active ? activeThumbnailRef : undefined} className={`min-w-0 ${count > 4 ? "w-[calc((100%-2.5rem)/4.5)] shrink-0 sm:w-[calc((100%-3rem)/4.5)]" : ""}`}>
              <Button
                type="button"
                variant={null}
                size={null}
                className={`relative flex aspect-[4/3] w-full overflow-hidden rounded-md border bg-muted ${active ? 'border-primary ring-2 ring-primary' : 'opacity-75 hover:opacity-100 focus-visible:opacity-100'}`}
                aria-label={`Show release photo ${index + 1}: ${release.model_name ?? 'Customer release'}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => setSlide({ index })}
              >
                <Image src={release.photoUrl} alt="" fill
                  sizes="(min-width: 1280px) 180px, (min-width: 1024px) 15vw, 25vw" className="object-cover" />
              </Button>
            </li>
          );
        })}
      </ul>
      <Modal open={Boolean(selected)} title={selected?.model_name ?? 'Customer release photo'} size="wide" onClose={() => setSelected(null)}>
        {selected && (
          <div className="space-y-4">
            <div className="relative h-[min(55dvh,32rem)] overflow-hidden rounded-lg bg-muted">
              <Image src={selected.photoUrl} alt={selected.model_name ?? 'Customer release photo'} fill
                sizes="(min-width: 768px) 768px, 95vw" className="object-contain" />
            </div>
            <div className="[&_p]:line-clamp-none"><ReleaseDetails release={selected} /></div>
          </div>
        )}
      </Modal>
    </section>
  );
}
