import { CalendarDays, Check } from 'lucide-react';
import { SEPARATOR, type MenuEntry } from '../../lib/actions';
import { dateRangeLabel, pickedDaysKind, type DateRange, type PickedDaysKind } from '../../lib/dateRange';
import { SINCE_PRESETS, localDay } from '../../lib/sincePresets';
import { ActionDropdownMenu } from '../../ui/menu/ActionDropdownMenu';
import { MenuChip } from '../../ui/ToggleChip';
import { pickDays } from './pickDays';

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

/** How far back the history goes: a preset ("Last month", "Any time"), or days picked on a calendar. */
export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const picked = pickedDaysKind(value);
  const pick = (kind: PickedDaysKind) => () => void pickDays(kind, value).then((days) => days && onChange(days));

  const entries: MenuEntry[] = [
    ...SINCE_PRESETS.map((preset) => ({ id: preset.value, label: preset.label, icon: preset.value === value ? Check : undefined, run: () => onChange(preset.value) })),
    SEPARATOR,
    { id: 'since', label: 'Since a date…', icon: picked === 'since' ? Check : undefined, run: pick('since') },
    { id: 'between', label: 'Between dates…', icon: picked === 'between' ? Check : undefined, run: pick('between') },
  ];

  return (
    <ActionDropdownMenu entries={entries} align="start">
      <MenuChip icon={<CalendarDays size={13} />}>{dateRangeLabel(value, localDay(new Date()))}</MenuChip>
    </ActionDropdownMenu>
  );
}
