import { monthOf, type DayLimits, type Month } from './calendarMonth';
import { isPickedDays, type DateRange, type PickedDays } from './dateRange';
import { localDay, sinceDateFor } from './sincePresets';

/** How the Custom dates dialog picks: one day to today, or two days. */
export type CustomDatesMode = 'since' | 'between';

/** Which end of the range a pick sets. */
export type RangeEnd = 'from' | 'to';

/** What the Custom dates dialog holds while the user picks (days are `YYYY-MM-DD`). */
export interface CustomDatesDraft {
  mode: CustomDatesMode;
  from?: string;
  to?: string;
  /** The end the next click on the calendar sets, outlined among the fields. */
  next: RangeEnd;
  /** The From field was clicked on a finished range: the next click moves only the first day. */
  fromOnly: boolean;
  /** The month the calendar shows. */
  month: Month;
}

/**
 * The dialog as it opens: on the days already picked, or, over a preset, since the preset's first day, so the user
 * adjusts what the list shows; "Any time", with no first day, since a month ago.
 */
export function customDatesDraftOf(range: DateRange, now: Date): CustomDatesDraft {
  if (isPickedDays(range)) return { mode: range.to ? 'between' : 'since', from: range.from, to: range.to, next: 'from', fromOnly: false, month: monthOf(range.from) };
  const from = sinceDateFor(range === 'anyTime' ? 'lastMonth' : range, now) ?? localDay(now);
  return { mode: 'since', from, next: 'from', fromOnly: false, month: monthOf(from) };
}

/** The other mode, keeping the first day: Between dates then asks for the last day. */
export function withMode(draft: CustomDatesDraft, mode: CustomDatesMode): CustomDatesDraft {
  const next = mode === 'between' && draft.from ? 'to' : 'from';
  return { ...draft, mode, to: undefined, next, fromOnly: false };
}

/**
 * A click on a day, as booking sites pick: the first click starts the range and the second ends it; a click on a
 * finished range starts a new one; a click before the first day, while the last is awaited, starts there instead.
 */
export function pickDay(draft: CustomDatesDraft, day: string): CustomDatesDraft {
  if (draft.mode === 'since') return { ...draft, from: day };
  if (draft.next === 'to' && draft.from) {
    // Before the first day, it becomes the first day, and the last is asked for again (a click on To included).
    if (day < draft.from) return { ...draft, from: day, to: undefined };
    return { ...draft, to: day, next: 'from', fromOnly: false };
  }
  if (draft.fromOnly && draft.to && day <= draft.to) return { ...draft, from: day, fromOnly: false };
  return { ...draft, from: day, to: undefined, next: 'to', fromOnly: false };
}

/** A click on a field: the next click sets that end only, and the calendar turns to its day. */
export function focusEnd(draft: CustomDatesDraft, end: RangeEnd): CustomDatesDraft {
  const day = draft[end];
  return { ...draft, next: end, fromOnly: end === 'from' && draft.to !== undefined, month: day ? monthOf(day) : draft.month };
}

/**
 * The day a drag holds still: the other end when it starts on an end of a finished range (so that end moves), the
 * first day while the last is awaited, or the day it starts on (so it draws a new range).
 */
export function dragAnchor(draft: CustomDatesDraft, day: string): string {
  if (draft.mode !== 'between' || !draft.from) return day;
  // The second click of a range that slips onto the next day still ends the range started by the first.
  if (!draft.to) return draft.next === 'to' ? draft.from : day;
  if (day === draft.from) return draft.to;
  if (day === draft.to) return draft.from;
  return day;
}

/** A drag from `anchor` to `day`: the range between them, finished. */
export function dragTo(draft: CustomDatesDraft, anchor: string, day: string): CustomDatesDraft {
  const [from, to] = anchor <= day ? [anchor, day] : [day, anchor];
  return { ...draft, from, to, next: 'from', fromOnly: false };
}

/** A field of the dialog: its end, its label, and whether the next click on the calendar sets it (outlined). */
export interface CustomDatesField {
  end: RangeEnd;
  label: string;
  next: boolean;
}

/** One field, Since, for a day to today; From and To for a range. */
export function customDatesFields(draft: CustomDatesDraft): CustomDatesField[] {
  if (draft.mode === 'since') return [{ end: 'from', label: 'Since', next: false }];
  return [
    { end: 'from', label: 'From', next: draft.next === 'from' },
    { end: 'to', label: 'To', next: draft.next === 'to' },
  ];
}

/** The calendar: its name for screen readers (the end it sets), the day the keyboard starts on, and whether drags pick. */
export function customDatesCalendar(draft: CustomDatesDraft): { label: string; keyboardDay?: string; draggable: boolean } {
  if (draft.mode === 'since') return { label: 'Since', keyboardDay: draft.from, draggable: false };
  return { label: draft.next === 'from' ? 'From' : 'To', keyboardDay: draft[draft.next] ?? draft.from, draggable: true };
}

/** The ends of a finished range, which a drag moves. */
export function grabbableDays(draft: CustomDatesDraft): string[] {
  return draft.mode === 'between' && draft.from && draft.to ? [draft.from, draft.to] : [];
}

/**
 * The days the calendar shows picked, and the band between them. While the last day is awaited, the band runs to the
 * day under the pointer, drawn as an end. Since a date marks its day alone: a band would read as a range picked.
 */
export function customDatesMarks(draft: CustomDatesDraft, hovered?: string): { picked: string[]; range?: { from: string; to: string } } {
  const { from } = draft;
  if (!from) return { picked: [] };
  if (draft.mode === 'since') return { picked: [from] };
  // The day under the pointer is drawn as the end it would be, so the band never stops at a bare day.
  const awaited = draft.next === 'to' && hovered !== undefined && hovered >= from ? hovered : undefined;
  const to = awaited ?? draft.to;
  if (!to) return { picked: [from] };
  return { picked: to === from ? [from] : [from, to], range: { from, to } };
}

/** No day after today. */
export function customDatesLimits(today: string): DayLimits {
  return { max: today };
}

/** The days Show applies, or none until they are all picked. */
export function customDays(draft: CustomDatesDraft): PickedDays | undefined {
  if (!draft.from) return undefined;
  if (draft.mode === 'since') return { from: draft.from };
  return draft.to ? { from: draft.from, to: draft.to } : undefined;
}

/** The line under the calendar: what the next click or drag does. */
export function customDatesHint(draft: CustomDatesDraft): string {
  if (draft.mode === 'since') return draft.from ? 'Click another day to change it.' : 'Click the first day to show.';
  if (!draft.from) return 'Click the first day, or drag across days.';
  if (draft.next === 'to') return draft.to ? 'Click the new last day.' : 'Now click the last day.';
  if (draft.fromOnly) return 'Click the new first day.';
  return 'Click to start again, or drag an end.';
}

/** A field's day with its year ("Nov 3, 2026"), read in UTC so it names the same day in every time zone. */
export function dayFieldLabel(day: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(Date.parse(`${day}T00:00:00Z`));
}
