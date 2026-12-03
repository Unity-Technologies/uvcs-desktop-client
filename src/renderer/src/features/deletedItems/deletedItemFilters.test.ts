import '../../testing/fakeWindow';
import { describe, expect, it } from 'vitest';
import type { DeletedItem } from '@shared/domain/deletedItem';
import { matchesWordFilter } from '../../lib/matchesAllWords';
import { EVERYONE } from '../../lib/peopleFilter';
import { DELETED_ITEMS_LIMIT, deletedItemFilterTexts, deletedItemPlace, deletedItemsQuery, deletionsShown, moreDeletionsNote, visibleDeletions } from './deletedItemFilters';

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

describe('deletedItemPlace', () => {
  it('splits a path into its name and folder, both from the root', () => {
    expect(deletedItemPlace('README.md')).toEqual({ name: 'README.md', folder: '/', serverPath: '/README.md' });
    expect(deletedItemPlace('src/game/Enemy.cs')).toEqual({ name: 'Enemy.cs', folder: '/src/game/', serverPath: '/src/game/Enemy.cs' });
    expect(deletedItemPlace('v1.2/notes.d')).toEqual({ name: 'notes.d', folder: '/v1.2/', serverPath: '/v1.2/notes.d' });
  });
});
