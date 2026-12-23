'use client';

import { useLayoutEffect, useRef } from 'react';

export function StatusNavigation<T extends string>({ label, tabs, counts, selected, onChange }: {
  label: string;
  tabs: readonly { id: T; label: string }[];
  counts?: Partial<Record<T, number>>;
  selected: string;
  onChange: (id: T) => void;
}) {
  const row = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = row.current;
    const active = container?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!container || !active) return;

    // Move only this row. scrollIntoView can also move the surrounding page.
    const reveal = () => {
      const bounds = container.getBoundingClientRect();
      const button = active.getBoundingClientRect();
      if (button.left < bounds.left) container.scrollLeft += button.left - bounds.left;
      else if (button.right > bounds.right) container.scrollLeft += button.right - bounds.right;
    };

    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    container.querySelectorAll('button').forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [selected, tabs]);

  return (
    <div ref={row} role="group" aria-label={label}
      className="scrollbar-hidden flex w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain">
      {tabs.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={selected === id}
          className="min-h-8 shrink-0 whitespace-nowrap rounded-md border bg-card px-2.5 py-1.5 text-xs font-medium xl:h-9 xl:px-3 xl:py-0 xl:text-sm pointer-coarse:min-h-11 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          onClick={() => onChange(id)}
        >
          {label} <span className="ml-1 tabular-nums">{counts?.[id] ?? '...'}</span>
        </button>
      ))}
    </div>
  );
}
