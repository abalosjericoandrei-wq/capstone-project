'use client';

import { useEffect, useRef } from 'react';

const editableField = 'input:not([type="hidden"], [type="button"], [type="submit"], [type="reset"], [type="image"], [readonly], :disabled), textarea:not([readonly], :disabled), select:not(:disabled)';

export function useRevealOrderAction<T extends HTMLElement>(openKey: boolean | string | null = true, focusTarget: 'field' | 'container' = 'field') {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!openKey) return;
    const reveal = () => {
      const container = ref.current;
      if (!container) return;

      container.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: focusTarget === 'container' ? 'start' : 'nearest',
      });

      if (focusTarget === 'container') {
        container.focus({ preventScroll: true });
        return;
      }

      const first = Array.from(container.querySelectorAll<HTMLElement>("[data-order-action-focus]:not(:disabled), " + editableField))
        .find((field) => field.getClientRects().length > 0 && field.tabIndex >= 0);
      first?.focus({ preventScroll: true });
    };

    let layoutFrame = 0;
    const frame = requestAnimationFrame(() => {
      if (focusTarget === 'container') layoutFrame = requestAnimationFrame(reveal);
      else reveal();
    });

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(layoutFrame);
    };
  }, [openKey, focusTarget]);

  return ref;
}