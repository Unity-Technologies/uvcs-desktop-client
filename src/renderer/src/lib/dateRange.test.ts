import { describe, expect, it } from 'vitest';
import { dateBoundsOf, dateRangeLabel, pickedDaysKind, pickedDaysOf } from './dateRange';

describe('dateBoundsOf', () => {
  const now = new Date(2026, 8, 25);

  it('counts a preset back from today, with no end', () => {
    expect(dateBoundsOf('lastWeek', now)).toEqual({ sinceDate: '2026-09-18' });
    expect(dateBoundsOf('anyTime', now)).toEqual({ sinceDate: undefined });
  });

  it('reads picked days as they were picked', () => {
    expect(dateBoundsOf({ from: '2026-08-17' }, now)).toEqual({ sinceDate: '2026-08-17' });
    expect(dateBoundsOf({ from: '2026-08-17', to: '2026-09-03' }, now)).toEqual({ sinceDate: '2026-08-17', untilDate: '2026-09-03' });
  });
});

describe('pickedDaysKind', () => {
  it('tells since a day from between two, and presets from both', () => {
    expect(pickedDaysKind({ from: '2026-08-17' })).toBe('since');
    expect(pickedDaysKind({ from: '2026-08-17', to: '2026-09-03' })).toBe('between');
    expect(pickedDaysKind('lastMonth')).toBeNull();
  });
});

describe('dateRangeLabel', () => {
  const today = '2026-11-30';

  it('names a preset as its menu does', () => {
    expect(dateRangeLabel('last3Months', today, 'en-US')).toBe('Last 3 months');
  });

  it('names picked days, with the year only when it is not this one', () => {
    expect(dateRangeLabel({ from: '2026-08-17' }, today, 'en-US')).toBe('Since Aug 17');
    expect(dateRangeLabel({ from: '2026-08-17', to: '2026-09-03' }, today, 'en-US')).toBe('Aug 17 – Sep 3');
    expect(dateRangeLabel({ from: '2025-12-20', to: '2026-01-05' }, today, 'en-US')).toBe('Dec 20, 2025 – Jan 5');
  });

  it('names the first of a month as that day, whatever the time zone', () => {
    expect(dateRangeLabel({ from: '2026-03-01' }, today, 'en-US')).toBe('Since Mar 1');
  });
});

describe('pickedDaysOf', () => {
  const today = '2026-11-30';

  it('applies nothing while a day is empty', () => {
    expect(pickedDaysOf('since', '', '', today)).toEqual({});
    expect(pickedDaysOf('between', '2026-08-17', '', today)).toEqual({});
  });

  it('keeps only the start for since a day', () => {
    expect(pickedDaysOf('since', '2026-08-17', '2026-09-03', today)).toEqual({ days: { from: '2026-08-17' } });
  });

  it('takes both days for between, the same day included', () => {
    expect(pickedDaysOf('between', '2026-08-17', '2026-09-03', today)).toEqual({ days: { from: '2026-08-17', to: '2026-09-03' } });
    expect(pickedDaysOf('between', '2026-08-17', '2026-08-17', today)).toEqual({ days: { from: '2026-08-17', to: '2026-08-17' } });
  });

  it('refuses a start after today or an end before the start', () => {
    expect(pickedDaysOf('since', '2026-12-01', '', today).error).toBe('Pick today or an earlier day.');
    expect(pickedDaysOf('between', '2026-09-03', '2026-08-17', today).error).toBe('The end date comes before the start date.');
  });
});
