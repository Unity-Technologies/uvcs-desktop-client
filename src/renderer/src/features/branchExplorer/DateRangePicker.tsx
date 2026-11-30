import { CalendarDays, Check } from 'lucide-react';
import { SEPARATOR, type MenuEntry } from '../../lib/actions';
import { dateRangeChoices, dateRangeLabel, type DateRange, type PickedDaysKind } from '../../lib/dateRange';
import { localDay } from '../../lib/sincePresets';
import { ActionDropdownMenu } from '../../ui/menu/ActionDropdownMenu';
import { MenuChip } from '../../ui/ToggleChip';
import { pickDays } from './pickDays';

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

/** How far back the history goes: a preset ("Last month", "Any time"), or days picked on a calendar. */
export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const { presets, picked } = dateRangeChoices(value);
  const pick = (kind: PickedDaysKind) => void pickDays(kind, value).then((days) => days && onChange(days));

  const entries: MenuEntry[] = [
    ...presets.map((choice) => ({ id: choice.pick, label: choice.label, icon: choice.checked ? Check : undefined, run: () => onChange(choice.pick) })),
    SEPARATOR,
    ...picked.map((choice) => ({ id: choice.pick, label: choice.label, icon: choice.checked ? Check : undefined, run: () => pick(choice.pick) })),
  ];

  return (
    <ActionDropdownMenu entries={entries} align="start">
      <MenuChip icon={<CalendarDays size={13} />}>{dateRangeLabel(value, localDay(new Date()))}</MenuChip>
    </ActionDropdownMenu>
  );
}
