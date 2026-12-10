import { ClipboardList, Clock, Upload } from 'lucide-react';

export function OrderNextStep({ label }: { label: string }) {
  const reuploaded = label.startsWith('Re-uploaded ');
  const waiting = label.startsWith('Waiting ');
  const Icon = reuploaded ? Upload : waiting ? Clock : ClipboardList;
  const color = reuploaded ? 'bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100'
    : waiting ? 'bg-muted text-muted-foreground'
      : 'bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-100';

  return (
    <p className={'mt-2 inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-sm font-semibold ' + color}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {label}
    </p>
  );
}
