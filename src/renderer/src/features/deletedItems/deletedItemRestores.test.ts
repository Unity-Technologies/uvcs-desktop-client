import { describe, expect, it } from 'vitest';
import type { DeletedItem } from '@shared/domain/deletedItem';
import { activatedRestores, deletedItemPairs, deletedItemRestores, restoreLabel } from './deletedItemRestores';

const repository = 'game@local';
const deletion = (id: number, path: string, changesetId: number): DeletedItem => ({ id, itemId: id + 100, path, changesetId, branch: '/main', owner: 'ana', date: '', repository });

const hero = deletion(1, 'Assets/Hero.png', 7);
const heroMeta = deletion(2, 'Assets/Hero.png.meta', 7);
const enemy = deletion(3, 'src/Enemy.cs', 9);

describe('deletedItemPairs', () => {
  it("shows a .meta deleted with its asset in the asset's row, and one deleted apart in its own", () => {
    const lateMeta = deletion(4, 'src/Enemy.cs.meta', 12);
    const pairs = deletedItemPairs([hero, heroMeta, enemy, lateMeta]);

    expect(pairs.shown).toEqual([hero, enemy, lateMeta]);
    expect(pairs.metaOf(hero)).toBe(heroMeta);
    expect(pairs.metaOf(enemy)).toBeUndefined();
  });
});

describe('deletedItemRestores', () => {
  const { metaOf } = deletedItemPairs([hero, heroMeta, enemy]);

  it('restores each where it was, from the changeset that deleted it, the meta with its asset', () => {
    expect(deletedItemRestores([hero, enemy], metaOf)).toEqual([
      { revision: { itemId: 101, deletedIn: 7, repository }, path: 'Assets/Hero.png' },
      { revision: { itemId: 102, deletedIn: 7, repository }, path: 'Assets/Hero.png.meta' },
      { revision: { itemId: 103, deletedIn: 9, repository }, path: 'src/Enemy.cs' },
    ]);
  });

  it('restores a path deleted more than once as its newest deletion left it', () => {
    const deletedAgain = deletion(5, 'src/Enemy.cs', 15);

    expect(deletedItemRestores([deletedAgain, enemy], metaOf)).toEqual([{ revision: { itemId: 105, deletedIn: 15, repository }, path: 'src/Enemy.cs' }]);
  });

  it('restores the selection a row opened belongs to, or the row alone', () => {
    expect(activatedRestores(enemy, [hero, enemy], metaOf).map((restore) => restore.path)).toEqual(['Assets/Hero.png', 'Assets/Hero.png.meta', 'src/Enemy.cs']);
    expect(activatedRestores(enemy, [hero], metaOf).map((restore) => restore.path)).toEqual(['src/Enemy.cs']);
  });

  it('names what comes back', () => {
    expect(restoreLabel([], [])).toBe('Restore');
    expect(restoreLabel([enemy], deletedItemRestores([enemy], metaOf))).toBe('Restore');
    expect(restoreLabel([hero], deletedItemRestores([hero], metaOf))).toBe('Restore with its .meta');
    expect(restoreLabel([hero, enemy], deletedItemRestores([hero, enemy], metaOf))).toBe('Restore 3 items');
  });
});
