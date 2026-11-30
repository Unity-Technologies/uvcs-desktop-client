import { SINCE_PRESETS, sinceDateFor, sincePresetLabel, type SincePreset } from './sincePresets';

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

/** "Last month", "Since Aug 17", "Aug 17 – Sep 3"; both days say their year when either is in another year than `today`. */
export function dateRangeLabel(range: DateRange, today: string, locale?: string): string {
  if (!isPickedDays(range)) return sincePresetLabel(range);
  const thisYear = today.slice(0, 4);
  const withYear = [range.from, range.to].some((day) => day !== undefined && day.slice(0, 4) !== thisYear);
  const from = dayLabel(range.from, withYear, locale);
  return range.to ? `${from} – ${dayLabel(range.to, withYear, locale)}` : `Since ${from}`;
}

/** The days the dates dialog can apply, or why a field can't be used; none of these while a day is still empty. */
export interface PickedDaysAnswer {
  days?: PickedDays;
  fromError?: string;
  toError?: string;
}

const NOT_AFTER_TODAY = 'Pick today or an earlier day.';

export function pickedDaysOf(kind: PickedDaysKind, from: string, to: string, today: string): PickedDaysAnswer {
  if (from > today) return { fromError: NOT_AFTER_TODAY };
  if (kind === 'between' && to > today) return { toError: NOT_AFTER_TODAY };
  if (!from) return {};
  if (kind === 'since') return { days: { from } };
  if (!to) return {};
  if (to < from) return { toError: 'The end date comes before the start date.' };
  return { days: { from, to } };
}

/** One entry of the date chip's menu: what choosing it does, and whether it is the range shown. */
export interface DateRangeChoice<Pick> {
  pick: Pick;
  label: string;
  checked: boolean;
}

/** The date chip's menu: every preset, then the ways to pick days, the range shown checked. */
export function dateRangeChoices(range: DateRange): { presets: DateRangeChoice<SincePreset>[]; picked: DateRangeChoice<PickedDaysKind>[] } {
  const kind = pickedDaysKind(range);
  return {
    presets: SINCE_PRESETS.map((preset) => ({ pick: preset.value, label: preset.label, checked: preset.value === range })),
    picked: [
      { pick: 'since', label: 'Since a date…', checked: kind === 'since' },
      { pick: 'between', label: 'Between dates…', checked: kind === 'between' },
    ],
  };
}

// A day is read and written in UTC, so it names the same day in every time zone.
function dayLabel(day: string, withYear: boolean, locale: string | undefined): string {
  const year: Intl.DateTimeFormatOptions = withYear ? { year: 'numeric' } : {};
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', ...year, timeZone: 'UTC' }).format(Date.parse(`${day}T00:00:00Z`));
}
