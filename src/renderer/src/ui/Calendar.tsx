import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { calendarMonth, dayAfterKey, dayTitle, monthOf, monthStep, monthTitle, tabStopDay, weekdayNames, type DayLimits, type Month } from '../lib/calendarMonth';
import styles from './Calendar.module.css';
import { IconButton } from './IconButton';

interface CalendarProps {
  /** What the calendar picks ("From"), its heading. */
  label: string;
  month: Month;
  onMonthChange: (month: Month) => void;
  /** The days shown as picked: one, or both ends of a range. */
  picked: readonly string[];
  /** The days between the range's ends. */
  range?: { from: string; to: string };
  today: string;
  limits: DayLimits;
  /** 0 for Sunday to 6 for Saturday. */
  firstWeekday: number;
  /** The day this calendar holds, where the keyboard starts. */
  value?: string;
  onPick: (day: string) => void;
}

/** One month to pick a day from: arrows for months and years, a grid of days the arrow keys move through. */
export function Calendar({ label, month, onMonthChange, picked, range, today, limits, firstWeekday, value, onPick }: CalendarProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<string>();
  const [moveFocus, setMoveFocus] = useState(false);
  const weeks = calendarMonth(month, { firstWeekday, picked, range, today, limits });
  const tabStop = tabStopDay(month, [focused, value, today], limits);

  useEffect(() => {
    if (!moveFocus) return;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${tabStop}"]`)?.focus();
    setMoveFocus(false);
  }, [moveFocus, tabStop]);

  const moveWithKeys = (event: KeyboardEvent<HTMLDivElement>): void => {
    const day = (event.target as HTMLElement).dataset.day;
    const next = day && dayAfterKey(day, event.key, event.shiftKey, firstWeekday, limits);
    if (!next) return;
    event.preventDefault();
    setFocused(next);
    setMoveFocus(true);
    if (monthOf(next) !== month) onMonthChange(monthOf(next));
  };

  const step = (count: number, name: string, icon: ReactNode) => {
    const next = monthStep(month, count, limits);
    return <IconButton size="small" label={name} icon={icon} disabled={next === null} onClick={() => next && onMonthChange(next)} />;
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.label}>{label}</div>
      <div className={styles.header}>
        {step(-12, 'Previous year', <ChevronsLeft size={14} />)}
        {step(-1, 'Previous month', <ChevronLeft size={14} />)}
        <div className={styles.title} aria-live="polite">
          {monthTitle(month)}
        </div>
        {step(1, 'Next month', <ChevronRight size={14} />)}
        {step(12, 'Next year', <ChevronsRight size={14} />)}
      </div>
      <div ref={gridRef} role="grid" aria-label={`${label}, ${monthTitle(month)}`} className={styles.grid} onKeyDown={moveWithKeys}>
        <div role="row" className={styles.week}>
          {weekdayNames(firstWeekday).map((name) => (
            <div key={name.long} role="columnheader" aria-label={name.long} className={styles.weekday}>
              {name.short}
            </div>
          ))}
        </div>
        {weeks.map((week, row) => (
          <div key={row} role="row" className={styles.week}>
            {week.map((day, column) =>
              day === null ? (
                <div key={column} role="gridcell" className={styles.blank} />
              ) : (
                <div key={day.day} role="gridcell" aria-selected={day.picked} className={styles.cell} data-in-range={day.inRange || undefined} data-range-end={day.rangeEnd}>
                  <button
                    type="button"
                    className={styles.day}
                    data-day={day.day}
                    data-picked={day.picked || undefined}
                    data-today={day.today || undefined}
                    tabIndex={day.day === tabStop ? 0 : -1}
                    disabled={day.disabled}
                    aria-label={dayTitle(day.day)}
                    aria-current={day.today ? 'date' : undefined}
                    onFocus={() => setFocused(day.day)}
                    onClick={() => onPick(day.day)}
                  >
                    {day.number}
                  </button>
                </div>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

