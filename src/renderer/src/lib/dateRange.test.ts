import { describe, expect, it } from 'vitest';
import { dateBoundsOf, dateRangeChoices, dateRangeLabel, pickedDaysKind, pickedDaysOf, type DateRange } from './dateRange';
import { SINCE_PRESETS } from './sincePresets';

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

  it('names picked days in this year without the year', () => {
    expect(dateRangeLabel({ from: '2026-08-17' }, today, 'en-US')).toBe('Since Aug 17');
    expect(dateRangeLabel({ from: '2026-08-17', to: '2026-09-03' }, today, 'en-US')).toBe('Aug 17 – Sep 3');
  });

  it('names the year of both days when any of them is in another year', () => {
    expect(dateRangeLabel({ from: '2023-02-08' }, today, 'en-US')).toBe('Since Feb 8, 2023');
    expect(dateRangeLabel({ from: '2023-02-08', to: '2026-11-30' }, today, 'en-US')).toBe('Feb 8, 2023 – Nov 30, 2026');
    expect(dateRangeLabel({ from: '2024-03-01', to: '2024-06-30' }, today, 'en-US')).toBe('Mar 1, 2024 – Jun 30, 2024');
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

  it('says which field holds a day after today', () => {
    expect(pickedDaysOf('since', '2026-12-01', '', today)).toEqual({ fromError: 'Pick today or an earlier day.' });
    expect(pickedDaysOf('between', '2026-12-01', '2026-11-30', today)).toEqual({ fromError: 'Pick today or an earlier day.' });
    expect(pickedDaysOf('between', '2026-08-17', '2026-12-01', today)).toEqual({ toError: 'Pick today or an earlier day.' });
  });

  it('ignores the end for since a day, even after today', () => {
    expect(pickedDaysOf('since', '2026-08-17', '2026-12-01', today)).toEqual({ days: { from: '2026-08-17' } });
  });

  it('refuses an end before the start, under the end', () => {
    expect(pickedDaysOf('between', '2026-09-03', '2026-08-17', today)).toEqual({ toError: 'The end date comes before the start date.' });
  });
});

describe('dateRangeChoices', () => {
  const checkedOf = (range: DateRange): string[] => {
    const { presets, picked } = dateRangeChoices(range);
    return [...presets, ...picked].filter((choice) => choice.checked).map((choice) => choice.label);
  };

  it('lists every preset, then the ways to pick days', () => {
    const { presets, picked } = dateRangeChoices('lastMonth');
    expect(presets.map((choice) => choice.pick)).toEqual(SINCE_PRESETS.map((preset) => preset.value));
    expect(picked.map((choice) => choice.label)).toEqual(['Since a date…', 'Between dates…']);
  });

  it('checks the range shown, and only it', () => {
    expect(checkedOf('lastMonth')).toEqual(['Last month']);
    expect(checkedOf({ from: '2026-08-17' })).toEqual(['Since a date…']);
    expect(checkedOf({ from: '2026-08-17', to: '2026-09-03' })).toEqual(['Between dates…']);
  });
});
