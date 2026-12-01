import { describe, expect, it } from 'vitest';
import { dateBoundsOf, dateRangeLabel, daysDraftOf, draftDays, draftCalendars, draftLimits, draftMarks, draftMonths, draftSummary, pickDraftDay, pickerStateOf, pickInPicker, presetChoices, rememberedDateRange, type DaysDraft } from './dateRange';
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

describe("the picker's draft", () => {
  const now = new Date(2026, 10, 30, 15);
  const today = '2026-11-30';
  const between: DaysDraft = { kind: 'between', from: '2026-08-17', to: '2026-09-03' };

  it("opens on the days picked, or on a preset's first day up to today", () => {
    expect(daysDraftOf({ from: '2026-08-17', to: '2026-09-03' }, now)).toEqual(between);
    expect(daysDraftOf({ from: '2026-08-17' }, now)).toEqual({ kind: 'since', from: '2026-08-17', to: today });
    expect(daysDraftOf('lastWeek', now)).toEqual({ kind: 'between', from: '2026-11-23', to: today });
    expect(daysDraftOf('anyTime', now)).toEqual({ kind: 'between', from: undefined, to: today });
  });

  it('moves the last day along when the first one is picked after it', () => {
    expect(pickDraftDay(between, 'from', '2026-08-01')).toEqual({ ...between, from: '2026-08-01' });
    expect(pickDraftDay(between, 'from', '2026-10-05')).toEqual({ ...between, from: '2026-10-05', to: '2026-10-05' });
    expect(pickDraftDay(between, 'to', '2026-09-20')).toEqual({ ...between, to: '2026-09-20' });
  });

  it('opens each calendar on its day, the first one on the month before the last before a day is picked', () => {
    expect(draftMonths(between)).toEqual({ from: '2026-08', to: '2026-09' });
    expect(draftMonths({ kind: 'between', to: today })).toEqual({ from: '2026-10', to: '2026-11' });
  });

  it('shows one calendar for since, From and To for between', () => {
    expect(draftCalendars({ ...between, kind: 'since' })).toEqual([{ end: 'from', label: 'Since' }]);
    expect(draftCalendars(between).map((calendar) => calendar.label)).toEqual(['From', 'To']);
  });

  it('turns the To calendar to its day when a From pick moves it, and leaves the months alone otherwise', () => {
    const open = pickerStateOf({ from: '2026-08-17', to: '2026-09-03' }, now);
    expect(open.months).toEqual({ from: '2026-08', to: '2026-09' });
    expect(pickInPicker(open, 'from', '2026-10-05')).toEqual({ draft: { ...between, from: '2026-10-05', to: '2026-10-05' }, months: { from: '2026-08', to: '2026-10' } });
    expect(pickInPicker(open, 'from', '2026-08-01').months).toEqual(open.months);
    expect(pickInPicker(open, 'to', '2026-09-20').months).toEqual(open.months);
  });

  it('lets no day after today be picked, nor a last day before the first', () => {
    expect(draftLimits(between, today)).toEqual({ from: { max: today }, to: { min: '2026-08-17', max: today } });
  });

  it('marks both ends and the days between, or the first day alone', () => {
    expect(draftMarks(between)).toEqual({ picked: ['2026-08-17', '2026-09-03'], range: { from: '2026-08-17', to: '2026-09-03' } });
    expect(draftMarks({ ...between, kind: 'since' })).toEqual({ picked: ['2026-08-17'] });
    expect(draftMarks({ kind: 'between', to: today })).toEqual({ picked: [] });
  });

  it('applies the days of its kind, and nothing before a first day is picked', () => {
    expect(draftDays(between)).toEqual({ from: '2026-08-17', to: '2026-09-03' });
    expect(draftDays({ ...between, kind: 'since' })).toEqual({ from: '2026-08-17' });
    expect(draftDays({ kind: 'between', to: today })).toBeUndefined();
  });

  it('names what Show applies as the chip will, or asks for the first day', () => {
    expect(draftSummary(between, today, 'en-US')).toBe('Aug 17 – Sep 3');
    expect(draftSummary({ ...between, kind: 'since' }, today, 'en-US')).toBe('Since Aug 17');
    expect(draftSummary({ kind: 'between', to: today }, today, 'en-US')).toBe('Pick the first day.');
  });
});

describe('presetChoices', () => {
  it('lists every preset, the one shown checked', () => {
    expect(presetChoices('lastMonth').map((choice) => choice.value)).toEqual(SINCE_PRESETS.map((preset) => preset.value));
    expect(presetChoices('lastMonth').filter((choice) => choice.checked).map((choice) => choice.label)).toEqual(['Last month']);
    expect(presetChoices({ from: '2026-08-17' }).some((choice) => choice.checked)).toBe(false);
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
