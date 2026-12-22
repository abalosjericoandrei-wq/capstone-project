export function NoteBlock({ label, value, emptyText }: { label: string; value?: string | null; emptyText?: string }) {
  if (!value?.trim() && !emptyText) return null;
  return (
    <div className="w-full min-w-0 space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
      <h4 className="font-medium">{label}</h4>
      {value?.trim() ? (
        <p className="whitespace-pre-wrap wrap-anywhere">{value}</p>
      ) : <p className="text-muted-foreground">{emptyText}</p>}
    </div>
  );
}
