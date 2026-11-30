import { sinceDateFor, sincePresetLabel, type SincePreset } from './sincePresets';

/** Days picked on a calendar (`YYYY-MM-DD`): from `from` up to today, or through `to`, both days included. */
export interface PickedDays {
  from: string;
  to?: string;
}

/** A time range: a preset counted back from today, or days the user picked. */
export type DateRange = SincePreset | PickedDays;

/** How days are picked: since a day, or between two. */
export type PickedDaysKind = 'since' | 'between';

/** The first and last days a range reads (`YYYY-MM-DD`), each left out where the range has no bound. */
export interface DateBounds {
  sinceDate?: string;
  untilDate?: string;
}

export function isPickedDays(range: DateRange): range is PickedDays {
  return typeof range === 'object';
}

export function pickedDaysKind(range: DateRange): PickedDaysKind | null {
  if (!isPickedDays(range)) return null;
  return range.to ? 'between' : 'since';
}

export function dateBoundsOf(range: DateRange, now = new Date()): DateBounds {
  if (!isPickedDays(range)) return { sinceDate: sinceDateFor(range, now) };
  return range.to ? { sinceDate: range.from, untilDate: range.to } : { sinceDate: range.from };
}

/** "Last month", "Since Aug 17", "Aug 17 – Sep 3"; a day in another year than `today` says its year. */
export function dateRangeLabel(range: DateRange, today: string, locale?: string): string {
  if (!isPickedDays(range)) return sincePresetLabel(range);
  const from = dayLabel(range.from, today, locale);
  return range.to ? `${from} – ${dayLabel(range.to, today, locale)}` : `Since ${from}`;
}

/** The days the dates dialog can apply, or why it can't; neither while a day is still empty. */
export function pickedDaysOf(kind: PickedDaysKind, from: string, to: string, today: string): { days?: PickedDays; error?: string } {
  if (!from) return {};
  if (from > today) return { error: 'Pick today or an earlier day.' };
  if (kind === 'since') return { days: { from } };
  if (!to) return {};
  if (to < from) return { error: 'The end date comes before the start date.' };
  return { days: { from, to } };
}

// A day is read and written in UTC, so it names the same day in every time zone.
function dayLabel(day: string, today: string, locale: string | undefined): string {
  const year: Intl.DateTimeFormatOptions = day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' };
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', ...year, timeZone: 'UTC' }).format(Date.parse(`${day}T00:00:00Z`));
}
