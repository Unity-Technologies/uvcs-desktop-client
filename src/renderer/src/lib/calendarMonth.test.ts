import { describe, expect, it } from 'vitest';
import { addMonths, calendarMonth, dayAfterKey, firstWeekdayOf, monthStep, monthTitle, tabStopDay, weekdayNames, type CalendarMonthOptions } from './calendarMonth';

const SUNDAY = 0;
const MONDAY = 1;
const options: CalendarMonthOptions = { firstWeekday: MONDAY, picked: [], today: '2026-11-30', limits: {} };

const numbers = (weeks: ReturnType<typeof calendarMonth>) => weeks.map((week) => week.map((day) => day?.number ?? null));

describe('calendarMonth', () => {
  it('lays a month out in six weeks from the first weekday, blank around its days', () => {
    // February 2026 starts on a Sunday.
    expect(numbers(calendarMonth('2026-02', options))).toEqual([
      [null, null, null, null, null, null, 1],
      [2, 3, 4, 5, 6, 7, 8],
      [9, 10, 11, 12, 13, 14, 15],
      [16, 17, 18, 19, 20, 21, 22],
      [23, 24, 25, 26, 27, 28, null],
      [null, null, null, null, null, null, null],
    ]);
    expect(numbers(calendarMonth('2026-02', { ...options, firstWeekday: SUNDAY }))[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('holds a leap day', () => {
    expect(calendarMonth('2028-02', options).flat().filter((day) => day !== null)).toHaveLength(29);
  });

  it('marks the picked days, the days between them, today and the days out of reach', () => {
    const days = calendarMonth('2026-11', { ...options, picked: ['2026-11-10', '2026-11-12'], range: { from: '2026-11-10', to: '2026-11-12' }, limits: { max: '2026-11-30' } }).flat();
    const look = (day: string) => days.find((each) => each?.day === day);
    expect(look('2026-11-10')).toMatchObject({ picked: true, inRange: false, rangeEnd: 'start' });
    expect(look('2026-11-11')).toMatchObject({ picked: false, inRange: true, rangeEnd: undefined });
    expect(look('2026-11-12')).toMatchObject({ picked: true, inRange: false, rangeEnd: 'end' });
    const oneDay = calendarMonth('2026-11', { ...options, picked: ['2026-11-10'], range: { from: '2026-11-10', to: '2026-11-10' } }).flat();
    expect(oneDay.find((each) => each?.day === '2026-11-10')?.rangeEnd).toBeUndefined();
    expect(look('2026-11-30')).toMatchObject({ today: true, disabled: false });
    expect(calendarMonth('2026-12', { ...options, limits: { max: '2026-11-30' } }).flat()[0]).toBeNull();
    expect(calendarMonth('2026-12', { ...options, limits: { max: '2026-11-30' } }).flat().find((day) => day !== null)).toMatchObject({ day: '2026-12-01', disabled: true });
  });
});

describe('addMonths', () => {
  it('moves across years, both ways', () => {
    expect(addMonths('2026-11', 2)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-05', -12)).toBe('2025-05');
  });
});

describe('monthStep', () => {
  const limits = { min: '2025-03-10', max: '2026-11-30' };

  it('moves by months and years', () => {
    expect(monthStep('2026-05', 1, limits)).toBe('2026-06');
    expect(monthStep('2026-05', -12, limits)).toBe('2025-05');
  });

  it('stops at the month of a limit, and goes nowhere from it', () => {
    expect(monthStep('2026-05', 12, limits)).toBe('2026-11');
    expect(monthStep('2026-11', 1, limits)).toBeNull();
    expect(monthStep('2025-10', -12, limits)).toBe('2025-03');
    expect(monthStep('2025-03', -1, limits)).toBeNull();
  });
});

describe('dayAfterKey', () => {
  const move = (day: string, key: string, shiftKey = false, limits = {}) => dayAfterKey(day, key, shiftKey, MONDAY, limits);

  it('moves by a day or a week with the arrows', () => {
    expect(move('2026-11-30', 'ArrowLeft')).toBe('2026-11-29');
    expect(move('2026-11-30', 'ArrowRight')).toBe('2026-12-01');
    expect(move('2026-11-03', 'ArrowUp')).toBe('2026-10-27');
    expect(move('2026-11-30', 'ArrowDown')).toBe('2026-12-07');
  });

  it("goes to the week's ends with Home and End", () => {
    // 2026-11-11 is a Wednesday.
    expect(move('2026-11-11', 'Home')).toBe('2026-11-09');
    expect(move('2026-11-11', 'End')).toBe('2026-11-15');
  });

  it('moves by a month with Page Up and Down, by a year with Shift, to the last day of a shorter month', () => {
    expect(move('2026-03-31', 'PageUp')).toBe('2026-02-28');
    expect(move('2026-11-15', 'PageDown')).toBe('2026-12-15');
    expect(move('2028-02-29', 'PageDown', true)).toBe('2029-02-28');
    expect(move('2026-11-15', 'PageUp', true)).toBe('2025-11-15');
  });

  it('stops at the limits, and ignores other keys', () => {
    expect(move('2026-11-30', 'ArrowRight', false, { max: '2026-11-30' })).toBe('2026-11-30');
    expect(move('2026-11-02', 'ArrowUp', false, { min: '2026-11-01' })).toBe('2026-11-01');
    expect(move('2026-11-30', 'a')).toBeNull();
  });
});

describe('tabStopDay', () => {
  it('takes the first candidate in the month and in reach, else the first day in reach', () => {
    expect(tabStopDay('2026-11', ['2026-10-05', '2026-11-08'], {})).toBe('2026-11-08');
    expect(tabStopDay('2026-11', [undefined], {})).toBe('2026-11-01');
    expect(tabStopDay('2026-11', ['2026-11-08'], { min: '2026-11-20' })).toBe('2026-11-20');
  });
});

describe('names', () => {
  it('names the weekdays from the first column, and the month', () => {
    expect(weekdayNames(MONDAY, 'en-US').map((name) => name.short)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(weekdayNames(SUNDAY, 'en-US')[0].long).toBe('Sunday');
    expect(monthTitle('2023-02', 'en-US')).toBe('February 2023');
  });

  it("starts the week on the locale's first day", () => {
    expect(firstWeekdayOf('en-US')).toBe(SUNDAY);
    expect(firstWeekdayOf('es-ES')).toBe(MONDAY);
  });
});
