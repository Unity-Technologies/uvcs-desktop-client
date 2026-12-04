import { CalendarDays } from 'lucide-react';
import { Fragment, useState } from 'react';
import { firstWeekdayOf } from '../../lib/calendarMonth';
import {
  customDatesCalendar,
  customDatesDraftOf,
  customDatesFields,
  customDatesHint,
  customDatesLimits,
  customDatesMarks,
  customDays,
  dayFieldLabel,
  dragAnchor,
  dragTo,
  focusEnd,
  grabbableDays,
  pickDay,
  withMode,
  type CustomDatesMode,
} from '../../lib/customDates';
import type { DateRange, PickedDays } from '../../lib/dateRange';
import { localDay } from '../../lib/sincePresets';
import { Button } from '../../ui/Button';
import { Calendar } from '../../ui/Calendar';
import { Dialog } from '../../ui/dialog/Dialog';
import { openDialog } from '../../ui/dialog/dialogStore';
import styles from './CustomDatesDialog.module.css';

interface CustomDatesDialogProps {
  value: DateRange;
  onApply: (days: PickedDays) => void;
  onClose: () => void;
}

const MODES: { value: CustomDatesMode; label: string }[] = [
  { value: 'since', label: 'Since a date' },
  { value: 'between', label: 'Between dates' },
];

/** Opens the Custom dates dialog on `value`; `onApply` gets the days picked when Show is pressed. */
export function openCustomDatesDialog(value: DateRange, onApply: (days: PickedDays) => void): void {
  openDialog((close) => (
    <CustomDatesDialog
      value={value}
      onApply={(days) => {
        onApply(days);
        close();
      }}
      onClose={close}
    />
  ));
}

/** Days picked on one calendar: since a day, or between two, clicked or dragged as on booking sites. */
export function CustomDatesDialog({ value, onApply, onClose }: CustomDatesDialogProps) {
  // Fixed while the dialog is open, so the limits and the draft agree on today even past midnight.
  const [{ today, firstWeekday }] = useState(() => ({ today: localDay(new Date()), firstWeekday: firstWeekdayOf(navigator.language) }));
  const [draft, setDraft] = useState(() => customDatesDraftOf(value, new Date()));
  const [hovered, setHovered] = useState<string>();
  const marks = customDatesMarks(draft, hovered);
  const days = customDays(draft);
  const apply = (): void => {
    if (days) onApply(days);
  };

  const calendar = customDatesCalendar(draft);

  return (
    <Dialog
      title="Custom dates"
      width={316}
      onClose={onClose}
      onSubmit={apply}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!days}>
            Show
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Days to show" className={styles.modes}>
        {MODES.map((mode) => (
          <label key={mode.value} className={styles.mode}>
            <input type="radio" name="custom-dates-mode" checked={draft.mode === mode.value} onChange={() => setDraft(withMode(draft, mode.value))} />
            {mode.label}
          </label>
        ))}
      </div>
      <div className={styles.fields}>
        {customDatesFields(draft).map((field, index) => {
          const day = draft[field.end];
          return (
            <Fragment key={field.end}>
              {index > 0 && <span className={styles.dash}>–</span>}
              <button type="button" className={styles.field} data-next={field.next || undefined} onClick={() => setDraft(focusEnd(draft, field.end))}>
                <span className={styles.fieldLabel}>{field.label}</span>
                <span className={styles.fieldBox}>
                  <CalendarDays size={13} />
                  {day ? dayFieldLabel(day) : <span className={styles.placeholder}>Pick a day</span>}
                </span>
              </button>
            </Fragment>
          );
        })}
      </div>
      <div>
        <Calendar
          label={calendar.label}
          month={draft.month}
          onMonthChange={(month) => setDraft({ ...draft, month })}
          picked={marks.picked}
          range={marks.range}
          today={today}
          limits={customDatesLimits(today)}
          firstWeekday={firstWeekday}
          value={calendar.keyboardDay}
          onPick={(day) => setDraft(pickDay(draft, day))}
          onHover={setHovered}
          drag={calendar.draggable ? { anchorFor: (day) => dragAnchor(draft, day), onDrag: (anchor, day) => setDraft((shown) => dragTo(shown, anchor, day)) } : undefined}
          grabbable={grabbableDays(draft)}
        />
        <p className={styles.hint}>{customDatesHint(draft)}</p>
      </div>
    </Dialog>
  );
}
