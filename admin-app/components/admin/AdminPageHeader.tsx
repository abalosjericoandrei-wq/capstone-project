import type { ReactNode } from 'react';

export function AdminPageHeader({ eyebrow, title, subtitle, titleId, titleAside }: {
  eyebrow: string;
  title: string;
  subtitle: ReactNode;
  titleId?: string;
  titleAside?: ReactNode;
}) {
  const heading = <h1 id={titleId} className="mt-1 break-words text-3xl font-semibold tracking-tight">{title}</h1>;

  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">{eyebrow}</p>
      {titleAside ? <div className="flex flex-wrap items-center gap-2">{heading}{titleAside}</div> : heading}
      <div className="mt-2 text-sm text-muted-foreground">{subtitle}</div>
    </div>
  );
}
