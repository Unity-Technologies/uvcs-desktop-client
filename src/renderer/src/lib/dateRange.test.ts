import { describe, expect, it } from 'vitest';
import { customChoice, dateBoundsOf, dateRangeLabel, presetChoices, rememberedDateRange } from './dateRange';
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

describe('presetChoices', () => {
  it('lists every preset, the one shown checked', () => {
    expect(presetChoices('lastMonth').map((choice) => choice.value)).toEqual(SINCE_PRESETS.map((preset) => preset.value));
    expect(presetChoices('lastMonth').filter((choice) => choice.checked).map((choice) => choice.label)).toEqual(['Last month']);
    expect(presetChoices({ from: '2026-08-17' }).some((choice) => choice.checked)).toBe(false);
  });
});

describe('customChoice', () => {
  const today = '2026-11-30';

  it('offers custom dates while a preset is shown', () => {
    expect(customChoice('lastMonth', today, 'en-US')).toEqual({ label: 'Custom dates…', checked: false });
  });

  it('names the days picked, checked, as the chip does, with Change… to reopen them', () => {
    expect(customChoice({ from: '2026-08-17', to: '2026-09-03' }, today, 'en-US')).toEqual({ label: 'Aug 17 – Sep 3', checked: true, action: 'Change…' });
    expect(customChoice({ from: '2026-08-17' }, today, 'en-US')).toEqual({ label: 'Since Aug 17', checked: true, action: 'Change…' });
  });
});

describe('rememberedDateRange', () => {
  it('reads presets, their older names and picked days', () => {
    expect(rememberedDateRange('lastMonth')).toBe('lastMonth');
    expect(rememberedDateRange('quarter')).toBe('last3Months');
    expect(rememberedDateRange({ from: '2026-08-17' })).toEqual({ from: '2026-08-17' });
    expect(rememberedDateRange({ from: '2026-08-17', to: '2026-09-03' })).toEqual({ from: '2026-08-17', to: '2026-09-03' });
  });

  it('drops what no longer reads as a range', () => {
    expect(rememberedDateRange('lastDecade')).toBeUndefined();
    expect(rememberedDateRange({ from: 'yesterday' })).toBeUndefined();
    expect(rememberedDateRange({ from: '2026-09-03', to: '2026-08-17' })).toBeUndefined();
    expect(rememberedDateRange(null)).toBeUndefined();
  });
});
