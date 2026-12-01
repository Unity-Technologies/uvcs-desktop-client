import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { customChoice, dateRangeLabel, presetChoices, type DateRange } from '../../lib/dateRange';
import { localDay } from '../../lib/sincePresets';
import { openDialog } from '../../ui/dialog/dialogStore';
import { FilterOptions } from '../../ui/FilterOptions';
import { Popover } from '../../ui/Popover';
import { MenuChip } from '../../ui/ToggleChip';
import { CustomDatesDialog } from './CustomDatesDialog';
import styles from './DateRangePicker.module.css';

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

/** A list's time range: a preset ("Last month", "Any time"), or custom dates picked in a dialog. */
export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const today = localDay(new Date());
  const custom = customChoice(value, today);
  const apply = (range: DateRange): void => {
    onChange(range);
    setOpen(false);
  };
  const pickCustomDates = (): void => {
    setOpen(false);
    openDialog((close) => (
      <CustomDatesDialog
        value={value}
        onApply={(days) => {
          onChange(days);
          close();
        }}
        onClose={close}
      />
    ));
  };

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      width="fit"
      trigger={<MenuChip icon={<CalendarDays size={13} />}>{dateRangeLabel(value, today)}</MenuChip>}
    >
      <FilterOptions
        label="Time range"
        kind="radio"
        options={presetChoices(value).map((choice) => ({ id: choice.value, label: choice.label, checked: choice.checked, onSelect: () => apply(choice.value) }))}
      />
      <FilterOptions
        label="Custom dates"
        kind="radio"
        options={[{ id: 'custom', label: <span className={styles.custom}>{custom.label}{custom.action && <span className={styles.change}>{custom.action}</span>}</span>, checked: custom.checked, onSelect: pickCustomDates }]}
      />
    </Popover>
  );
}
