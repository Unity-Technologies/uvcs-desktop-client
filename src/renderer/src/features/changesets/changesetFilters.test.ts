import '../../testing/fakeWindow';
import { describe, expect, it } from 'vitest';
import { workspacePlace, type Place } from '@shared/domain/place';
import type { Changeset } from '@shared/domain/changeset';
import type { Label } from '@shared/domain/label';
import { compactFilter } from '../../lib/compactFilter';
import { EVERYONE, MINE } from '../../lib/peopleFilter';
import { isFiltering, rememberedFilters } from '../../lib/viewFilters';
import { filteredNow } from '../../testing/filteredNow';
import {
  ALL_BRANCHES,
  branchOf,
  branchScopeIn,
  type BranchScope,
  CHANGESET_SESSION_FILTERS,
  changesetChoices as choicesOf,
  changesetChoicesEmptyText,
  changesetRowTexts,
  changesetsCap,
  CLEARED_CHANGESET_FILTERS,
  CURRENT_BRANCH,
  DEFAULT_CHANGESET_FILTERS,
  isFilteringChangesets,
  changesetsTextsOf,
  noChangesetsHint,
  pickedBranchFilters,
  shownFilters,
  shownFiltersChange,
  toQueryFilter,
  type ChangesetFilters,
} from './changesetFilters';
import { useChangesetFilters } from './changesetsViewStore';

const today = new Date(2026, 8, 25);

const WORKSPACE = workspacePlace('/ws');
const OTHER = workspacePlace('/other');
/** The view's filters with `name` picked in `place`. */
const picked = (place: Place, name: string): ChangesetFilters => ({ ...DEFAULT_CHANGESET_FILTERS, ...pickedBranchFilters(place, name) });
const ALL = { kind: 'all' } as const;

describe('toQueryFilter', () => {
  it('restricts by date by default', () => {
    expect(toQueryFilter(DEFAULT_CHANGESET_FILTERS, undefined, today)).toEqual({
      sinceDate: '2026-08-26',
      owners: undefined,
      branch: undefined,
      limit: undefined,
    });
  });

  it('applies mine and a branch, and caps "any time"', () => {
    const filter = toQueryFilter({ since: 'anyTime', people: MINE }, '/main/ui', today);
    expect(filter).toEqual({ sinceDate: undefined, owners: ['me'], branch: '/main/ui', limit: 2000 });
  });

  it('caps picked days, which can span years, and bounds them on both ends', () => {
    expect(toQueryFilter({ since: { from: '2015-01-01', to: '2026-09-03' }, people: EVERYONE }, undefined, today)).toEqual({
      sinceDate: '2015-01-01',
      untilDate: '2026-09-03',
      owners: undefined,
      branch: undefined,
      limit: 2000,
    });
  });

  it('asks for the people picked, so "any time" reaches their newest', () => {
    const filter = toQueryFilter({ since: 'anyTime', people: { mine: true, others: ['zoe', 'ana'] } }, undefined, today);
    expect(filter.owners).toEqual(['me', 'ana', 'zoe']);
  });

  it('asks for a branch picked by name as written, nested and non-ASCII', () => {
    const name = '/main/características-del-niño/日本語のブランチ名-テスト';
    const scope = branchScopeIn(picked(WORKSPACE, name), WORKSPACE, '/main');
    expect(toQueryFilter(DEFAULT_CHANGESET_FILTERS, branchOf(scope), today).branch).toBe(name);
  });

  // One query key, one `cm find`: the view keys its query by the compacted filter (`useChangesets`).
  it('asks the same query for "This branch" and the same branch picked by name', () => {
    const current = branchScopeIn(CURRENT_BRANCH, WORKSPACE, '/main/ui');
    const pickedByName = branchScopeIn(picked(WORKSPACE, '/main/ui'), WORKSPACE, '/main/ui');
    const queryOf = (scope: BranchScope) => compactFilter(toQueryFilter(DEFAULT_CHANGESET_FILTERS, branchOf(scope), today));
    expect(queryOf(current)).toEqual(queryOf(pickedByName));
    expect(queryOf(current)).toEqual({ sinceDate: '2026-08-26', branch: '/main/ui' });
  });
});

describe('branchScopeIn', () => {
  it('reads every branch, the workspace\'s own, or the one picked', () => {
    expect(branchScopeIn(ALL_BRANCHES, WORKSPACE, '/main')).toEqual(ALL);
    expect(branchScopeIn(CURRENT_BRANCH, WORKSPACE, '/main/ui')).toEqual({ kind: 'current', name: '/main/ui' });
    expect(branchScopeIn(picked(WORKSPACE, '/main/task'), WORKSPACE, '/main/ui')).toEqual({ kind: 'picked', name: '/main/task' });
  });

  it('reads every branch while "This branch" has none to follow (a label loaded)', () => {
    expect(branchScopeIn(CURRENT_BRANCH, WORKSPACE, undefined)).toEqual(ALL);
  });

  // The store outlives the workspace a window shows; another repository may have no such branch, or another one.
  it('leaves out a branch picked in another workspace', () => {
    expect(branchScopeIn(picked(OTHER, '/main/task'), WORKSPACE, '/main')).toEqual(ALL);
  });
});

describe('isFilteringChangesets', () => {
  it('is on with a branch that applies here, and off with one that does not', () => {
    const filters = picked(OTHER, '/main/task');
    expect(isFilteringChangesets('', shownFilters(filters, WORKSPACE), branchScopeIn(filters, WORKSPACE, '/main'))).toBe(false);
    expect(isFilteringChangesets('', shownFilters(filters, OTHER), branchScopeIn(filters, OTHER, '/main'))).toBe(true);
    expect(isFilteringChangesets('fix', DEFAULT_CHANGESET_FILTERS, ALL)).toBe(true);
    expect(isFilteringChangesets('', { ...DEFAULT_CHANGESET_FILTERS, people: MINE }, ALL)).toBe(true);
  });
});

describe('a picked branch', () => {
  const remembered = { ...DEFAULT_CHANGESET_FILTERS, since: 'lastWeek', people: MINE } as const;

  it("shows the branch's whole history by everyone, while the remembered time range and people wait", () => {
    const filters = { ...remembered, ...pickedBranchFilters(WORKSPACE, '/main/task') };
    expect(shownFilters(filters, WORKSPACE)).toEqual({ since: 'anyTime', people: EVERYONE });
    expect(shownFilters(filters, OTHER)).toEqual({ since: 'lastWeek', people: MINE });
    expect(shownFilters({ ...filters, ...ALL_BRANCHES }, WORKSPACE)).toEqual({ since: 'lastWeek', people: MINE });
  });

  it('takes changes to the time range and people as its own, and gives them to the remembered ones once gone', () => {
    const filters = { ...remembered, ...pickedBranchFilters(WORKSPACE, '/main/task') };
    expect(shownFiltersChange(filters.pickedBranch, WORKSPACE, { since: 'lastYear' })).toEqual({ pickedBranch: { ...filters.pickedBranch, since: 'lastYear' } });
    expect(shownFiltersChange(filters.pickedBranch, OTHER, { since: 'lastYear' })).toEqual({ since: 'lastYear' });
    expect(shownFiltersChange(null, WORKSPACE, { people: EVERYONE })).toEqual({ people: EVERYONE });
  });
});

describe("Changesets' Clear filters", () => {
  it('shows everyone, empties the text and every branch again, keeping the time range', () => {
    const store = useChangesetFilters;
    store.getState().update({ people: MINE, since: 'lastYear', ...pickedBranchFilters(WORKSPACE, '/main/task'), text: 'fix' });

    store.getState().clear();

    const { text, people, since, onlyCurrentBranch, pickedBranch } = store.getState();
    expect({ text, people, since, onlyCurrentBranch, pickedBranch }).toEqual({ text: '', people: EVERYONE, since: 'lastYear', onlyCurrentBranch: false, pickedBranch: null });
    expect(isFiltering(store.getState(), CLEARED_CHANGESET_FILTERS)).toBe(false);
  });
});

describe("Changesets' remembered filters", () => {
  it('keep "This branch" across sessions and a branch picked by name for the session', () => {
    expect(rememberedFilters({ ...DEFAULT_CHANGESET_FILTERS, ...CURRENT_BRANCH }, CHANGESET_SESSION_FILTERS)).toMatchObject({ onlyCurrentBranch: true });
    const remembered = rememberedFilters(picked(WORKSPACE, '/main/task'), CHANGESET_SESSION_FILTERS);
    expect(remembered).not.toHaveProperty('pickedBranch');
  });
});

describe("the Changesets view's filter", () => {
  const changeset: Changeset = {
    id: 42,
    guid: 'g',
    branch: '/main/login',
    comment: 'Fix the login button',
    owner: 'jane.doe@unity3d.com',
    date: '',
    parent: 41,
    repository: 'r@s',
  };
  const matchesSearch = (search: string, labels: readonly Label[] = []) =>
    filteredNow([changeset], changesetsTextsOf(new Map([[42, labels]])), { query: search }).length === 1;

  it('matches the id, comment, author and branch case-insensitively', () => {
    expect(['42', 'LOGIN BUTTON', 'jane', 'main/login'].every((search) => matchesSearch(search))).toBe(true);
    expect(matchesSearch('checkout')).toBe(false);
  });

  it('matches the author as the table shows it', () => {
    expect(matchesSearch('Jane Doe')).toBe(true);
  });

  it('takes each word on its own, in any order, labels too', () => {
    expect(matchesSearch('button jane')).toBe(true);
    expect(matchesSearch('button rocket')).toBe(false);
    expect(matchesSearch('bl042 login', [{ name: 'BL042' } as Label])).toBe(true);
  });

  it('looks through the labels of each changeset, and only its own', () => {
    const other = { ...changeset, id: 43, comment: 'Other' };
    const textsOf = changesetsTextsOf(new Map([[43, [{ name: 'BL043' } as Label]]]));
    expect(filteredNow([changeset, other], textsOf, { query: 'bl043' }).map((shown) => shown.id)).toEqual([43]);
  });
});

describe('noChangesetsHint', () => {
  it('suggests a longer time range, which the filters look within', () => {
    expect(noChangesetsHint('lastMonth', false)).toBe('Try a longer time range.');
    expect(noChangesetsHint('lastMonth', true)).toBe('The filters look within the time range. Try a longer one.');
  });

  it("doesn't suggest a longer range than any time", () => {
    expect(noChangesetsHint('anyTime', false)).toBe('Nothing was checked in yet.');
    expect(noChangesetsHint('anyTime', true)).toBe('Any time reads the newest 2,000 changesets.');
  });
});

describe('changesetsCap', () => {
  it('says when any time stopped at its cap, and nothing while the count tells it all', () => {
    expect(changesetsCap(12, 2000, 'anyTime')).toBe('12 shown of the newest 2,000');
    expect(changesetsCap(2000, 2000, 'anyTime')).toBe('The newest 2,000');
    expect(changesetsCap(12, 40, 'anyTime')).toBeUndefined();
    expect(changesetsCap(2000, 2000, 'lastMonth')).toBeUndefined();
  });

  it('says when picked days stopped at the cap too', () => {
    expect(changesetsCap(2000, 2000, { from: '2015-01-01', to: '2026-09-03' })).toBe('The newest 2,000');
  });
});

describe('changesetChoicesEmptyText', () => {
  it('points to older changesets when the newest were listed', () => {
    expect(changesetChoicesEmptyText(null, 'newest')).toBe('No changesets found. Type a number to pick an older one.');
  });

  it("points to any other when a branch's were listed, which may have none", () => {
    expect(changesetChoicesEmptyText(null, 'some')).toBe('No changesets found. Type a number to pick any other.');
  });

  it('says why the read failed, and how to pick one anyway', () => {
    expect(changesetChoicesEmptyText(new Error('Server down'), 'some')).toBe("Couldn't read the changesets: Server down. Type a number to pick one.");
  });
});

describe('changesetChoices', () => {
  const changeset = (id: number, comment = '', branch = '/main'): Changeset => ({ id, guid: `g${id}`, branch, comment, owner: 'ana', date: '', parent: id - 1, repository: 'game@local' });
  const recent = [changeset(50, 'Fix the menu'), changeset(42, 'Add the menu\nWith its icons', '/main/ui'), changeset(41, 'Ship 42 levels')];
  /** More than the three read: the read stopped at its limit, so older changesets exist. */
  const NOT_REACHED = 10;
  /** What the picker offers, its search filtering the changesets read as the picker's list filter does. */
  const changesetChoices = (read: readonly Changeset[] | undefined, limit: number | undefined, exclude: number | undefined, search: string) =>
    choicesOf(filteredNow(read ?? [], changesetRowTexts, { query: search }), read, limit, exclude, search);
  const choices = (search: string, read: readonly Changeset[] = recent, limit = NOT_REACHED) => changesetChoices(read, limit, 50, search);
  const ids = (search: string) => choices(search).map((choice) => choice.id);

  it('offers the newest changesets read, leaving out the one being compared', () => {
    expect(ids('')).toEqual([42, 41]);
  });

  it("looks through what a row shows: the number, the comment's first line, the branch's own name", () => {
    expect(ids('menu')).toEqual([42]);
    expect(ids('ship levels')).toEqual([41]);
    expect(ids('ui')).toEqual([42]);
    expect(ids('icons')).toEqual([]);
    expect(ids('ana')).toEqual([]);
  });

  it('puts a changeset typed by number first, with its row when it was read, then the others that mention it', () => {
    expect(choices('42')).toEqual([{ id: 42, changeset: recent[1] }, { id: 41, changeset: recent[2] }]);
    expect(ids('cs:41')).toEqual([41]);
  });

  it('offers a changeset older than those read by its number alone, when the read stopped at its limit', () => {
    expect(choices('7', recent, 3)).toEqual([{ id: 7 }]);
  });


  it('says a number names no changeset when the read had every changeset there: older ones, between or newer', () => {
    expect(choices('7')).toEqual([{ id: 7, missing: true }]);
    expect(choices('45', recent, 3)).toEqual([{ id: 45, missing: true }]);
    expect(choices('60', recent, 3)).toEqual([{ id: 60, missing: true }]);
  });

  it("offers any number typed by its number alone when those read are some of the repository's, not its newest (a branch's)", () => {
    expect(changesetChoices(recent, undefined, 50, '45')).toEqual([{ id: 45 }]);
    expect(changesetChoices(recent, undefined, 50, '42')).toEqual([{ id: 42, changeset: recent[1] }, { id: 41, changeset: recent[2] }]);
  });

  it('offers any number typed while the changesets are unread, or the read failed', () => {
    expect(changesetChoices(undefined, NOT_REACHED, 50, '7')).toEqual([{ id: 7 }]);
    expect(changesetChoices(undefined, NOT_REACHED, 50, '')).toEqual([]);
  });

  it('never offers the changeset being compared, even typed', () => {
    expect(ids('50')).toEqual([]);
  });
});
