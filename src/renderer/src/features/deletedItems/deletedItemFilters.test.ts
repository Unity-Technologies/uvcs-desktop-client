import '../../testing/fakeWindow';
import { describe, expect, it } from 'vitest';
import type { DeletedItem } from '@shared/domain/deletedItem';
import { matchesWordFilter } from '../../lib/matchesAllWords';
import { EVERYONE } from '../../lib/peopleFilter';
import { DELETED_ITEMS_LIMIT, deletedItemFilterTexts, deletedItemsAbout, deletedItemsQuery, deletionsShown, deletionsSummary, deletionsUnder, moreDeletionsNote, visibleDeletions } from './deletedItemFilters';

const today = new Date(2026, 11, 3);
const enemy: DeletedItem = { id: 99, itemId: 87, path: 'src/Enemy.cs', changesetId: 42, branch: '/main/task', owner: 'ana.diaz@unity3d.com', date: '', repository: 'game@local' };

describe('what Deleted items asks the server for', () => {
  it('puts the time range and the people picked into the query, with one deletion past the limit', () => {
    expect(deletedItemsQuery({ since: 'last15Days', people: { mine: true, others: ['zoe'] } }, today)).toEqual({
      sinceDate: '2026-11-18',
      owners: ['me', 'zoe'],
      limit: DELETED_ITEMS_LIMIT + 1,
    });
  });

  it('asks for any time by everyone with no date and no owner', () => {
    expect(deletedItemsQuery({ since: 'anyTime', people: EVERYONE }, today)).toEqual({ sinceDate: undefined, owners: undefined, limit: DELETED_ITEMS_LIMIT + 1 });
  });
});

describe('deletionsShown', () => {
  const read = (count: number) => Array.from({ length: count }, (_, id) => ({ ...enemy, id }));

  it('shows every deletion read up to the limit', () => {
    expect(deletionsShown(read(DELETED_ITEMS_LIMIT))).toMatchObject({ more: false });
    expect(deletionsShown(read(DELETED_ITEMS_LIMIT)).deletions).toHaveLength(DELETED_ITEMS_LIMIT);
  });

  it('tells there are more when cm printed one past it, and shows only the limit', () => {
    const shown = deletionsShown(read(DELETED_ITEMS_LIMIT + 1));

    expect(shown.more).toBe(true);
    expect(shown.deletions).toHaveLength(DELETED_ITEMS_LIMIT);
    expect(moreDeletionsNote()).toBe('More than 5,000: pick a shorter time range');
  });
});

describe('the deleted items filter', () => {
  const matches = (search: string) => matchesWordFilter(deletedItemFilterTexts(enemy), search);

  it('looks through the path, branch, changeset and who deleted it', () => {
    expect(['enemy', 'src/Enemy', 'main/task', '42', 'Ana Diaz', 'ana.diaz@unity3d'].every(matches)).toBe(true);
    expect(matches('player')).toBe(false);
  });
});

describe('visibleDeletions', () => {
  const mine = { ...enemy, id: 1, owner: 'me@unity3d.com' };
  const zoes = { ...enemy, id: 2, path: 'docs', owner: 'zoe@unity3d.com' };

  it('keeps the rows of the people picked that hold every word typed, in their order', () => {
    const rows = [mine, zoes, enemy];

    expect(visibleDeletions(rows, { people: EVERYONE, me: 'me@unity3d.com', text: '' })).toEqual(rows);
    expect(visibleDeletions(rows, { people: { mine: true, others: [] }, me: 'me@unity3d.com', text: '' })).toEqual([mine]);
    expect(visibleDeletions(rows, { people: EVERYONE, me: 'me@unity3d.com', text: 'docs zoe' })).toEqual([zoes]);
    expect(visibleDeletions(rows, { people: { mine: true, others: [] }, me: 'me@unity3d.com', text: 'docs' })).toEqual([]);
  });
});

describe('deletionsUnder', () => {
  const docs = { ...enemy, id: 1, path: 'docs' };
  const guide = { ...enemy, id: 2, path: 'docs/guide.md' };
  const docsOld = { ...enemy, id: 3, path: 'docs-old/notes.md' };
  const rows = [docs, guide, docsOld, enemy];

  it('keeps the folder and what was under it, never a sibling that starts with its name', () => {
    expect(deletionsUnder(rows, 'docs')).toEqual([docs, guide]);
  });

  it('keeps every deletion for the workspace root', () => {
    expect(deletionsUnder(rows, '')).toEqual(rows);
  });
});

describe('what the dialog says', () => {
  it('names the folder it was opened on, from the root', () => {
    expect(deletedItemsAbout()).toBe('Files and folders deleted in this repository, on any branch.');
    expect(deletedItemsAbout('src/game')).toBe('Files and folders deleted from /src/game, on any branch.');
  });

  it('counts the rows, the ones the filters keep of all, or says there were too many', () => {
    expect(deletionsSummary({ shown: 1, total: 1, more: false })).toBe('1 deleted item');
    expect(deletionsSummary({ shown: 12, total: 1204, more: false })).toBe('12 of 1,204 deleted items');
    expect(deletionsSummary({ shown: 12, total: 5000, more: true })).toBe('More than 5,000: pick a shorter time range');
  });
});
