import { SINCE_PRESETS, sinceDateFor, sincePresetLabel, sincePresetOf, type SincePreset } from './sincePresets';

/** Days picked on a calendar (`YYYY-MM-DD`): from `from` up to today, or through `to`, both days included. */
export interface PickedDays {
  from: string;
  to?: string;
}

/** A time range: a preset counted back from today, or days the user picked. */
export type DateRange = SincePreset | PickedDays;

/** The first and last days a range reads (`YYYY-MM-DD`), each left out where the range has no bound. */
export interface DateBounds {
  sinceDate?: string;
  untilDate?: string;
}

export function isPickedDays(range: DateRange): range is PickedDays {
  return typeof range === 'object';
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

/** The presets, the one shown checked. */
export function presetChoices(range: DateRange): { value: SincePreset; label: string; checked: boolean }[] {
  return SINCE_PRESETS.map((preset) => ({ value: preset.value, label: preset.label, checked: preset.value === range }));
}

/** The menu's last row: "Custom dates…", or the days picked, checked, with "Change…" to reopen the dialog on them. */
export function customChoice(range: DateRange, today: string, locale?: string): { label: string; checked: boolean; action?: string } {
  return isPickedDays(range) ? { label: dateRangeLabel(range, today, locale), checked: true, action: 'Change…' } : { label: 'Custom dates…', checked: false };
}

/** A range remembered by an earlier session, if it still reads as one: a preset (by any of its names) or picked days. */
export function rememberedDateRange(remembered: unknown): DateRange | undefined {
  const preset = sincePresetOf(remembered);
  if (preset !== undefined) return preset;
  if (typeof remembered !== 'object' || remembered === null) return undefined;
  const { from, to } = remembered as Record<string, unknown>;
  if (!isDay(from)) return undefined;
  if (to === undefined) return { from };
  return isDay(to) && from <= to ? { from, to } : undefined;
}

function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// A day is read and written in UTC, so it names the same day in every time zone.
function dayLabel(day: string, withYear: boolean, locale: string | undefined): string {
  const year: Intl.DateTimeFormatOptions = withYear ? { year: 'numeric' } : {};
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', ...year, timeZone: 'UTC' }).format(Date.parse(`${day}T00:00:00Z`));
}
