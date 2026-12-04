import { describe, expect, it } from 'vitest';
import { deletedItemOf, deletedItemPathReader, deletedItemsArgs, FOUND_DELETED_ITEMS } from './deletedItems';
import { findQueryArgs, roundTripDate } from './findQuery';
import { recordsIn, recordsOutput } from './testing/cmOutput';

const ENEMY = { id: 99, itemid: 87, changeset: 2, branch: 'br:/main', owner: 'ana@acme.com', date: '2026-12-03T11:56:05.0000000+01:00', repname: 'game', repserver: 'local' };

describe('deletedItemsArgs', () => {
  it('asks cm for the deletions in the time range by the people picked, unsorted, as cm sorts none', () => {
    expect(deletedItemsArgs({ sinceDate: '2026-11-01', owners: ['me'], limit: 5001 })).toEqual(
      findQueryArgs(FOUND_DELETED_ITEMS, `where date >= '${roundTripDate('2026-11-01')}' and owner = 'me' limit 5001`),
    );
  });

  it("names the repository outside a workspace, and reads every deletion when nothing filters", () => {
    expect(deletedItemsArgs({}, 'game@local')).toEqual(findQueryArgs(FOUND_DELETED_ITEMS, '', 'game@local'));
  });
});

describe('FOUND_DELETED_ITEMS', () => {
  it('reads each deletion with its changeset and the branch without its spec prefix', () => {
    const [found] = recordsIn(recordsOutput(FOUND_DELETED_ITEMS, { ...ENEMY, path: '/src/Enemy.cs' }), FOUND_DELETED_ITEMS);

    expect(found).toEqual({
      id: 99,
      itemId: 87,
      printedPath: '/src/Enemy.cs',
      changesetId: 2,
      branch: '/main',
      owner: 'ana@acme.com',
      date: '2026-12-03T11:56:05.0000000+01:00',
      repository: 'game@local',
    });
  });
});

describe('deletedItemPathReader', () => {
  it("reads a workspace's paths relative to it, as cm prints them there whatever the case of its root", () => {
    const pathOf = deletedItemPathReader('C:\\Wks\\game', 'win32');

    expect(pathOf('c:\\wks\\game\\src\\Enemy.cs')).toBe('src/Enemy.cs');
    expect(pathOf('c:\\wks\\game\\docs')).toBe('docs');
  });

  it('reads server paths outside a workspace, printed with the OS separator', () => {
    expect(deletedItemPathReader(undefined, 'win32')('\\notes\\Café menú.txt')).toBe('notes/Café menú.txt');
    expect(deletedItemPathReader(undefined, 'linux')('/src/back\\slash.cs')).toBe('src/back\\slash.cs');
  });

  it("composes macOS' decomposed names", () => {
    const decomposed = '/Users/ana/game/notes/Cafe\u0301.txt';

    expect(deletedItemPathReader('/Users/ana/game', 'darwin')(decomposed)).toBe('notes/Café.txt');
    expect(deletedItemPathReader(undefined, 'darwin')('/notes/Cafe\u0301.txt')).toBe('notes/Café.txt');
  });

  it('gives the deletion its read path', () => {
    const [found] = recordsIn(recordsOutput(FOUND_DELETED_ITEMS, { ...ENEMY, path: '/src/Enemy.cs' }), FOUND_DELETED_ITEMS);

    expect(deletedItemOf(found!, deletedItemPathReader(undefined, 'linux'))).toMatchObject({ id: 99, path: 'src/Enemy.cs' });
  });
});
