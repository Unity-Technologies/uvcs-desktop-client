import { useState } from 'react';
import { firstWeekdayOf, monthOf } from '../../lib/calendarMonth';
import { daysDraftOf, draftDays, draftLimits, draftMarks, draftSummary, pickDraftDay, presetChoices, type DateRange, type PickedDaysKind, type RangeEnd } from '../../lib/dateRange';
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
  const now = new Date();
  const today = localDay(now);
  const firstWeekday = firstWeekdayOf(navigator.language);
  const [draft, setDraft] = useState(() => daysDraftOf(value, now));
  const [months, setMonths] = useState<Record<RangeEnd, string>>(() => ({ from: monthOf(draft.from ?? today), to: monthOf(draft.to) }));
  const limits = draftLimits(draft, today);
  const marks = draftMarks(draft);
  const days = draftDays(draft);

  const pick = (end: RangeEnd, day: string): void => {
    const next = pickDraftDay(draft, end, day);
    setDraft(next);
    if (next.to !== draft.to) setMonths((shown) => ({ ...shown, to: monthOf(next.to) }));
  };

  const calendar = (end: RangeEnd, label: string) => (
    <Calendar
      label={label}
      month={months[end]}
      onMonthChange={(month) => setMonths((shown) => ({ ...shown, [end]: month }))}
      picked={marks.picked}
      range={marks.range}
      today={today}
      limits={limits[end]}
      firstWeekday={firstWeekday}
      value={draft[end]}
      onPick={(day) => pick(end, day)}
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
        <SegmentedControl label="Pick days" value={draft.kind} segments={KINDS} onChange={(kind) => setDraft({ ...draft, kind })} />
        <div className={styles.calendars}>
          {calendar('from', draft.kind === 'since' ? 'Since' : 'From')}
          {draft.kind === 'between' && calendar('to', 'To')}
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
