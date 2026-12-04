import { addDays } from '@shared/calendarDays';

/** A month on the calendar, `YYYY-MM`. Days are `YYYY-MM-DD`. */
export type Month = string;

/** The days a calendar lets the user pick, both included; no bound where left out. */
export interface DayLimits {
  min?: string;
  max?: string;
}

/** What a calendar's day shows: picked, inside the picked range, today, or out of reach. */
export interface CalendarDay {
  day: string;
  number: number;
  picked: boolean;
  inRange: boolean;
  /** Which end of a range of two days or more it is, where the band between them starts or stops. */
  rangeEnd?: 'start' | 'end';
  today: boolean;
  disabled: boolean;
}

export interface CalendarMonthOptions {
  /** The first column, 0 for Sunday to 6 for Saturday. */
  firstWeekday: number;
  /** The days shown as picked: one, or both ends of a range. */
  picked: readonly string[];
  /** The days between the range's ends, both left out. */
  range?: { from: string; to: string };
  today: string;
  limits: DayLimits;
}

/** Always six weeks, so a calendar keeps its height from month to month and what's under it never moves. */
const WEEKS_SHOWN = 6;

export function monthOf(day: string): Month {
  return day.slice(0, 7);
}

export function addMonths(month: Month, count: number): Month {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + count;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/**
 * The month `count` months away that a calendar's arrows show, stopped at the month of the nearest limit, or `null`
 * when the calendar shows that month already.
 */
export function monthStep(month: Month, count: number, { min, max }: DayLimits): Month | null {
  let next = addMonths(month, count);
  if (min !== undefined && next < monthOf(min)) next = monthOf(min);
  if (max !== undefined && next > monthOf(max)) next = monthOf(max);
  return next === month ? null : next;
}

/** The month's weeks, `null` where a week holds a day of another month. */
export function calendarMonth(month: Month, options: CalendarMonthOptions): (CalendarDay | null)[][] {
  const first = `${month}-01`;
  const lead = (weekdayOf(first) - options.firstWeekday + 7) % 7;
  const weeks: (CalendarDay | null)[][] = [];
  for (let week = 0; week < WEEKS_SHOWN; week++) {
    const days: (CalendarDay | null)[] = [];
    for (let column = 0; column < 7; column++) {
      const day = addDays(first, week * 7 + column - lead);
      days.push(monthOf(day) === month ? dayOf(day, options) : null);
    }
    weeks.push(days);
  }
  return weeks;
}

/**
 * The day a key moves the focus to, or `null` for a key that doesn't move it: arrows by a day or a week, Home and
 * End to the week's ends, Page Up and Page Down by a month, by a year with Shift. Kept within `limits`.
 */
export function dayAfterKey(day: string, key: string, shiftKey: boolean, firstWeekday: number, limits: DayLimits): string | null {
  const moved = movedDay(day, key, shiftKey, firstWeekday);
  return moved === null ? null : withinLimits(moved, limits);
}

/** The day that takes the Tab key in a month: the focused one, else the picked one, else the first one in reach. */
export function tabStopDay(month: Month, candidates: readonly (string | undefined)[], limits: DayLimits): string {
  const inMonth = candidates.find((day) => day !== undefined && monthOf(day) === month && isInLimits(day, limits));
  return inMonth ?? withinLimits(`${month}-01`, limits);
}

export function isInLimits(day: string, { min, max }: DayLimits): boolean {
  return (min === undefined || day >= min) && (max === undefined || day <= max);
}

/** The calendar's column heads, from its first weekday: a narrow name to show, and the whole one to read aloud. */
export function weekdayNames(firstWeekday: number, locale?: string): { short: string; long: string }[] {
  const short = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  // 2023-01-01 is a Sunday.
  return Array.from({ length: 7 }, (_, column) => {
    const date = Date.parse(`${addDays('2023-01-01', (firstWeekday + column) % 7)}T00:00:00Z`);
    return { short: short.format(date), long: long.format(date) };
  });
}

/** "February 2023". */
export function monthTitle(month: Month, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${month}-01T00:00:00Z`));
}

/** "Wednesday, February 8, 2023", what a screen reader says for a day. */
export function dayTitle(day: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(Date.parse(`${day}T00:00:00Z`));
}

/** The weekday a locale's weeks start on, 0 for Sunday; Monday where the locale doesn't say. */
export function firstWeekdayOf(locale: string): number {
  // `getWeekInfo` in newer Chromium, `weekInfo` in older; `firstDay` counts 1 for Monday to 7 for Sunday.
  const info = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
  const firstDay = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay ?? 1;
  return firstDay % 7;
}

function dayOf(day: string, { picked, range, today, limits }: CalendarMonthOptions): CalendarDay {
  return {
    day,
    number: Number(day.slice(8)),
    picked: picked.includes(day),
    inRange: range !== undefined && day > range.from && day < range.to,
    rangeEnd: range === undefined || range.from === range.to ? undefined : day === range.from ? 'start' : day === range.to ? 'end' : undefined,
    today: day === today,
    disabled: !isInLimits(day, limits),
  };
}

function movedDay(day: string, key: string, shiftKey: boolean, firstWeekday: number): string | null {
  const column = (weekdayOf(day) - firstWeekday + 7) % 7;
  switch (key) {
    case 'ArrowLeft':
      return addDays(day, -1);
    case 'ArrowRight':
      return addDays(day, 1);
    case 'ArrowUp':
      return addDays(day, -7);
    case 'ArrowDown':
      return addDays(day, 7);
    case 'Home':
      return addDays(day, -column);
    case 'End':
      return addDays(day, 6 - column);
    case 'PageUp':
      return sameDayInMonth(day, shiftKey ? -12 : -1);
    case 'PageDown':
      return sameDayInMonth(day, shiftKey ? 12 : 1);
    default:
      return null;
  }
}

/** The same day of another month, or that month's last day when it is shorter (Jan 31 to Feb 28). */
function sameDayInMonth(day: string, months: number): string {
  const month = addMonths(monthOf(day), months);
  const lastDay = addDays(`${addMonths(month, 1)}-01`, -1);
  const wanted = `${month}-${day.slice(8)}`;
  return wanted > lastDay ? lastDay : wanted;
}

function withinLimits(day: string, { min, max }: DayLimits): string {
  if (min !== undefined && day < min) return min;
  if (max !== undefined && day > max) return max;
  return day;
}

function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}
