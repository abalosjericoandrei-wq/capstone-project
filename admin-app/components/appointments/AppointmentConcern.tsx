export const concernField = {
  label: 'What needs attention',
  helperText: 'Describe the symptoms, damage, or service needed.',
};

export function AppointmentConcern({ value }: { value: string | null | undefined }) {
  return (
    <div className="w-full min-w-0 space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
      <h4 className="font-medium">{concernField.label}</h4>
      {value?.trim() ? (
        <p className="whitespace-pre-wrap wrap-anywhere">{value}</p>
      ) : <p className="text-muted-foreground">No concern provided.</p>}
    </div>
  );
}
