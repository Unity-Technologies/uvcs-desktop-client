import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { dateRangeLabel, type DateRange } from '../../lib/dateRange';
import { localDay } from '../../lib/sincePresets';
import { Popover } from '../../ui/Popover';
import { MenuChip } from '../../ui/ToggleChip';
import { DateRangePanel } from './DateRangePanel';

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

/** A list's time range: a preset ("Last month", "Any time"), or days picked on calendars. */
export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const apply = (range: DateRange): void => {
    onChange(range);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      width="auto"
      trigger={<MenuChip icon={<CalendarDays size={13} />}>{dateRangeLabel(value, localDay(new Date()))}</MenuChip>}
    >
      <DateRangePanel value={value} onApply={apply} />
    </Popover>
  );
}
