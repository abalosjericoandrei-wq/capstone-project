import { Upload } from 'lucide-react';

const dateFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
});

export function OrderDocumentReuploaded({ timestamp }: { timestamp: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <Upload className="size-3.5" aria-hidden="true" />
      Re-uploaded
      <time dateTime={timestamp} className="font-medium">{dateFormat.format(new Date(timestamp))}</time>
    </span>
  );
}
