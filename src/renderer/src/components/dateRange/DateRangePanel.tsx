import { useState } from 'react';
import { firstWeekdayOf } from '../../lib/calendarMonth';
import { draftCalendars, draftDays, draftLimits, draftMarks, draftSummary, pickerStateOf, pickInPicker, presetChoices, type DateRange, type PickedDaysKind, type RangeEnd } from '../../lib/dateRange';
import { localDay } from '../../lib/sincePresets';
import { Button } from '../../ui/Button';
import { Calendar } from '../../ui/Calendar';
import { FilterOptions } from '../../ui/FilterOptions';
import { SegmentedControl } from '../../ui/SegmentedControl';
import styles from './DateRangePanel.module.css';

interface DateRangePanelProps {
  value: DateRange;
  onApply: (range: DateRange) => void;
}

const KINDS: { value: PickedDaysKind; label: string }[] = [
  { value: 'since', label: 'Since a date' },
  { value: 'between', label: 'Between dates' },
];

/** The time range picker's content: the presets, which apply at once, beside calendars for picked days. */
export function DateRangePanel({ value, onApply }: DateRangePanelProps) {
  // Fixed while the popover is open, so the limits and the draft agree on today even past midnight.
  const [{ today, firstWeekday, opened }] = useState(() => ({ today: localDay(new Date()), firstWeekday: firstWeekdayOf(navigator.language), opened: pickerStateOf(value, new Date()) }));
  const [{ draft, months }, setPicker] = useState(opened);
  const limits = draftLimits(draft, today);
  const marks = draftMarks(draft);
  const days = draftDays(draft);

  const calendar = (end: RangeEnd, label: string) => (
    <Calendar
      key={end}
      label={label}
      month={months[end]}
      onMonthChange={(month) => setPicker((shown) => ({ ...shown, months: { ...shown.months, [end]: month } }))}
      picked={marks.picked}
      range={marks.range}
      today={today}
      limits={limits[end]}
      firstWeekday={firstWeekday}
      value={draft[end]}
      onPick={(day) => setPicker((shown) => pickInPicker(shown, end, day))}
    />
  );

  return (
    <div className={styles.panel}>
      <FilterOptions
        label="Time range"
        kind="radio"
        placement="side"
        options={presetChoices(value).map((choice) => ({ id: choice.value, label: choice.label, checked: choice.checked, onSelect: () => onApply(choice.value) }))}
      />
      <div className={styles.days}>
        <SegmentedControl label="Pick days" value={draft.kind} segments={KINDS} onChange={(kind) => setPicker((shown) => ({ ...shown, draft: { ...shown.draft, kind } }))} />
        <div className={styles.calendars}>
          {draftCalendars(draft).map(({ end, label }) => calendar(end, label))}
        </div>
        <div className={styles.footer}>
          <span className={styles.summary}>{draftSummary(draft, today)}</span>
          <Button variant="primary" disabled={!days} onClick={() => days && onApply(days)}>
            Show
          </Button>
        </div>
      </div>
    </div>
  );
}
