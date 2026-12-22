import { NoteBlock } from '@/components/ui/NoteBlock';

export const concernField = {
  label: 'What needs attention',
  helperText: 'Describe the symptoms, damage, or service needed.',
};

export function AppointmentConcern({ value }: { value: string | null | undefined }) {
  return <NoteBlock label={concernField.label} value={value} emptyText="No concern provided." />;
}
