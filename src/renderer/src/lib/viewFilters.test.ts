import { describe, expect, it } from 'vitest';
import { EVERYONE, MINE } from './peopleFilter';
import { clearedFilters, isFiltering, rememberedFilters, restoredFilters } from './viewFilters';

const DEFAULTS = { text: '', people: EVERYONE, since: 'lastMonth', status: 'any', layout: 'list' };

describe('isFiltering', () => {
  it('is off with nothing typed, everyone, and the kinds as cleared', () => {
    expect(isFiltering(DEFAULTS, { status: 'any' })).toBe(false);
  });

  it('is on with text, people or a kind narrowing the list, but not for the time range', () => {
    expect(isFiltering({ ...DEFAULTS, text: 'fix' })).toBe(true);
    expect(isFiltering({ ...DEFAULTS, text: '  ' })).toBe(false);
    expect(isFiltering({ ...DEFAULTS, people: MINE })).toBe(true);
    expect(isFiltering({ ...DEFAULTS, status: 'Open' }, { status: 'any' })).toBe(true);
    expect(isFiltering({ ...DEFAULTS, since: 'anyTime' }, { status: 'any' })).toBe(false);
  });

  it('compares a list kept by a filter by its items, so a list equal to the cleared one is no filter', () => {
    const cleared = { states: ['Draft', 'Open'] };
    expect(isFiltering({ ...DEFAULTS, states: ['Draft', 'Open'] }, cleared)).toBe(false);
    expect(isFiltering({ ...DEFAULTS, states: ['Open'] }, cleared)).toBe(true);
    expect(isFiltering({ ...DEFAULTS, states: ['Open', 'Draft'] }, cleared)).toBe(true);
  });
});

describe('clearedFilters', () => {
  it('empties the text, shows everyone and resets the kinds', () => {
    expect(clearedFilters<typeof DEFAULTS>({ status: 'any' })).toEqual({ status: 'any', text: '', people: EVERYONE });
  });
});

describe('rememberedFilters', () => {
  it('keeps the options and Mine, not the text, the people by name or the actions', () => {
    const state = { ...DEFAULTS, text: 'fix', people: { mine: true, others: ['ana'] }, update: () => undefined };
    expect(rememberedFilters(state)).toEqual({ people: MINE, since: 'lastMonth', status: 'any', layout: 'list' });
  });

  it("keeps for the session only what the view says is the repository's, such as a branch picked by name", () => {
    const state = { ...DEFAULTS, branch: '/main/task' };
    expect(rememberedFilters(state, ['branch'])).toEqual({ people: EVERYONE, since: 'lastMonth', status: 'any', layout: 'list' });
  });
});

describe('restoredFilters', () => {
  it('turns the old Mine chip into the people filter', () => {
    expect(restoredFilters({ onlyMine: true, since: 'lastYear', layout: 'tree' }, DEFAULTS)).toEqual({ people: MINE, since: 'lastYear', layout: 'tree' });
  });

  it("reads the Branch Explorer's former date ranges, and drops what the view no longer has", () => {
    expect(restoredFilters({ since: 'quarter', gone: 1, layout: 3 }, DEFAULTS)).toEqual({ since: 'last3Months' });
    expect(restoredFilters({ since: 'fortnight' }, DEFAULTS)).toEqual({ since: 'lastMonth' });
  });

  it('keeps the days picked for a time range, and falls back to the default for days that no longer read', () => {
    expect(restoredFilters({ since: { from: '2026-08-17', to: '2026-09-03' } }, DEFAULTS)).toEqual({ since: { from: '2026-08-17', to: '2026-09-03' } });
    expect(restoredFilters({ since: { from: '2026-09-03', to: '2026-08-17' } }, DEFAULTS)).toEqual({ since: 'lastMonth' });
  });

  it("keeps what today's store remembers as it is, so a new version reads every view's filters again harmlessly", () => {
    const remembered = rememberedFilters({ ...DEFAULTS, people: MINE, since: 'anyTime', status: 'Open', layout: 'tree' });
    expect(restoredFilters(remembered, DEFAULTS)).toEqual(remembered);
  });

  it('reads a filter the view renamed as its upgrade says, checked like the rest', () => {
    const upgrade = (old: Record<string, unknown>) => (old.legacyStatus === true ? { status: 'Open' } : {});
    expect(restoredFilters({ legacyStatus: true, layout: 'tree' }, DEFAULTS, upgrade)).toEqual({ status: 'Open', layout: 'tree' });
    expect(restoredFilters({ legacyStatus: false, status: 'Done' }, DEFAULTS, upgrade)).toEqual({ status: 'Done' });
  });

  it('never restores people picked by name', () => {
    expect(restoredFilters({ people: { mine: false, others: ['ana'] } }, DEFAULTS)).toEqual({ people: EVERYONE });
    expect(restoredFilters(null, DEFAULTS)).toEqual({});
  });
});
