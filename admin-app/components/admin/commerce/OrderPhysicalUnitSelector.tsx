'use client';

import { Button } from '@/components/ui/Button';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { formatOrderUnit } from '@/lib/order-unit-label';

export function OrderPhysicalUnitSelector({
  label, units, selected, excludedIds, onChange, disabled, clearLabel = 'Clear selection',
}: {
  label: string;
  units: { id: string; serial_number: string; motor_number: string }[];
  selected: string;
  excludedIds: Set<string>;
  onChange: (value: string) => void;
  disabled: boolean;
  clearLabel?: string | null;
}) {
  const options = units.filter((unit) => !excludedIds.has(unit.id))
    .map((unit) => ({ value: unit.id, label: formatOrderUnit(unit) }));

  return (
    <div className="min-w-0 space-y-1">
      <SearchableSelect label={label} value={selected} options={options} browseOnFocus
        placeholder="Search serial or motor number"
        emptyMessage="No available units match this search."
        helperText={options.length === 0 ? 'No unassigned units available for this line at the order branch.' : undefined}
        onChange={onChange} disabled={disabled || options.length === 0} />
      {selected && clearLabel && (
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange('')}>
          {clearLabel}
        </Button>
      )}
    </div>
  );
}