import { addMonths, monthOf, type DayLimits, type Month } from './calendarMonth';
import { localDay, SINCE_PRESETS, sinceDateFor, sincePresetLabel, sincePresetOf, type SincePreset } from './sincePresets';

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

/** Which calendar of the picker: the first day's, or the last day's. */
export type RangeEnd = 'from' | 'to';

/** What the picker's calendars hold while the user picks; `from` stays empty until a day is picked. */
export interface DaysDraft {
  kind: PickedDaysKind;
  from?: string;
  to: string;
}

/** The picker as it opens on `range`: its days, or a preset's first day up to today. */
export function daysDraftOf(range: DateRange, now: Date): DaysDraft {
  const today = localDay(now);
  if (isPickedDays(range)) return { kind: range.to ? 'between' : 'since', from: range.from, to: range.to ?? today };
  return { kind: 'between', from: sinceDateFor(range, now), to: today };
}

/** A day picked on one of the calendars; a first day after the last one moves the last one with it. */
export function pickDraftDay(draft: DaysDraft, end: RangeEnd, day: string): DaysDraft {
  if (end === 'to') return { ...draft, to: day };
  return { ...draft, from: day, to: day > draft.to ? day : draft.to };
}

/** The months the calendars open on: each one's day, or, before a first day is picked, the month before the last day's. */
export function draftMonths(draft: DaysDraft): Record<RangeEnd, Month> {
  return { from: draft.from ? monthOf(draft.from) : addMonths(monthOf(draft.to), -1), to: monthOf(draft.to) };
}

/** The calendars the picker shows for its kind, each with its heading: one for since, From and To for between. */
export function draftCalendars(draft: DaysDraft): { end: RangeEnd; label: string }[] {
  if (draft.kind === 'since') return [{ end: 'from', label: 'Since' }];
  return [
    { end: 'from', label: 'From' },
    { end: 'to', label: 'To' },
  ];
}

/** The picker while open: the days its calendars hold, and the month each one shows. */
export interface PickerState {
  draft: DaysDraft;
  months: Record<RangeEnd, Month>;
}

export function pickerStateOf(range: DateRange, now: Date): PickerState {
  const draft = daysDraftOf(range, now);
  return { draft, months: draftMonths(draft) };
}

/** A day picked on a calendar; when it moves the last day along, the To calendar turns to that day's month. */
export function pickInPicker({ draft, months }: PickerState, end: RangeEnd, day: string): PickerState {
  const next = pickDraftDay(draft, end, day);
  return { draft: next, months: next.to === draft.to ? months : { ...months, to: monthOf(next.to) } };
}

/** The days each calendar lets the user pick: none after today, and no last day before the first. */
export function draftLimits(draft: DaysDraft, today: string): Record<RangeEnd, DayLimits> {
  return { from: { max: today }, to: { min: draft.from, max: today } };
}

/** The days the calendars show as picked, and the range between them. */
export function draftMarks(draft: DaysDraft): { picked: string[]; range?: { from: string; to: string } } {
  if (!draft.from) return { picked: [] };
  if (draft.kind === 'since') return { picked: [draft.from] };
  return { picked: [draft.from, draft.to], range: { from: draft.from, to: draft.to } };
}

/** The days "Show" applies, or none until the first day is picked. */
export function draftDays(draft: DaysDraft): PickedDays | undefined {
  if (!draft.from) return undefined;
  return draft.kind === 'since' ? { from: draft.from } : { from: draft.from, to: draft.to };
}

/** What "Show" would apply, as the chip will name it, or what is still to pick. */
export function draftSummary(draft: DaysDraft, today: string, locale?: string): string {
  const days = draftDays(draft);
  return days ? dateRangeLabel(days, today, locale) : 'Pick the first day.';
}

/** The presets, the one shown checked. */
export function presetChoices(range: DateRange): { value: SincePreset; label: string; checked: boolean }[] {
  return SINCE_PRESETS.map((preset) => ({ value: preset.value, label: preset.label, checked: preset.value === range }));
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
