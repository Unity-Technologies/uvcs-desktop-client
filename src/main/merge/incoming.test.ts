import { describe, expect, it } from 'vitest';
import { FOUND_CHANGESETS } from '../cm/foundObjects';
import { change, changesetsFound, diffRecord, formatOutput, foundLine, pendingStatus, statusHeader } from '../cm/testing/cmOutput';
import { INCOMING_CHANGESETS_PAGE } from '@shared/domain/incoming';
import { cmFails, fakeCmClient } from '../cm/testing/fakeCmClient';
import {
  branchHeadArgs,
  incomingChangesetsArgs,
  INCOMING_CHECK_LIMIT,
  readBranchHead,
  readChangesetIncomingChanges,
  readIncomingChanges,
  readIncomingChangesetPage,
  readIncomingSummary,
  summarizeIncoming,
} from './incoming';

describe('the incoming summary', () => {
  it('asks only for the numbers and owners of the newest changesets after the loaded one on the branch, one more than it counts', () => {
    const [find, object, where, format, ...rest] = incomingChangesetsArgs("/main/o'brien", 41);
    expect([find, object, where, rest]).toEqual([
      'find',
      'changeset',
      `where changesetid > 41 and branch like '/main/o%brien' order by changesetid desc limit ${INCOMING_CHECK_LIMIT + 1}`,
      ['--nototal'],
    ]);
    expect(format).toMatch(/^--format=\{changesetid\}.\{owner\}/);
  });

  it('counts them, takes the newest as the head and names each author once, newest first', () => {
    const incoming = [
      { id: 43, owner: 'bob' },
      { id: 45, owner: 'ana' },
      { id: 44, owner: 'bob' },
    ];
    expect(summarizeIncoming('/main', 41, incoming, 100)).toEqual({
      branch: '/main',
      loadedChangeset: 41,
      headChangeset: 45,
      changesetCount: 3,
      countCapped: false,
      authors: ['ana', 'bob'],
    });
    expect(summarizeIncoming('/main', 41, [], 100)).toEqual({ branch: '/main', loadedChangeset: 41, headChangeset: 41, changesetCount: 0, countCapped: false, authors: [] });
  });

  it('stops counting at its limit: one more changeset than the limit says there are more', () => {
    const incoming = [{ id: 50, owner: 'ana' }, { id: 49, owner: 'bob' }, { id: 48, owner: 'eve' }];
    expect(summarizeIncoming('/main', 41, incoming.slice(0, 2), 2)).toMatchObject({ headChangeset: 50, changesetCount: 2, countCapped: false });
    expect(summarizeIncoming('/main', 41, incoming, 2)).toMatchObject({ headChangeset: 50, changesetCount: 2, countCapped: true, authors: ['ana', 'bob'] });
  });

  it('costs one bounded find however far behind the workspace is', async () => {
    const behind = formatOutput(...Array.from({ length: INCOMING_CHECK_LIMIT + 1 }, (_, index) => [1000 - index, 'ana']));
    const { cm, commands, lines, linesVia } = fakeCmClient({ 'find changeset': behind });

    const summary = await readIncomingSummary(cm, '/w', { branch: '/main', loadedChangeset: 41 });

    expect(summary).toMatchObject({ headChangeset: 1000, changesetCount: INCOMING_CHECK_LIMIT, countCapped: true, authors: ['ana'] });
    expect(lines()).toHaveLength(1);
    expect(linesVia('query')).toEqual(lines());
    expect(commands[0]?.readsRecords).toBe(true);
  });
});

describe("a branch's head", () => {
  it('asks only for the number of the newest changeset on the branch', () => {
    const [find, object, where, format, ...rest] = branchHeadArgs('/main/task');
    expect([find, object, where, rest]).toEqual(['find', 'changeset', "where branch = '/main/task' order by changesetid desc limit 1", ['--nototal']]);
    expect(format).toMatch(/^--format=\{changesetid\}/);
  });

  it('is that changeset, read with one find as records', async () => {
    const { cm, lines, commands } = fakeCmClient({ 'find changeset': formatOutput([43]) });

    expect(await readBranchHead(cm, '/w', '/main')).toBe(43);
    expect(lines()).toHaveLength(1);
    expect(commands[0]?.readsRecords).toBe(true);
  });

  it('is null on a branch without changesets', async () => {
    const { cm } = fakeCmClient({ 'find changeset': '' });

    expect(await readBranchHead(cm, '/w', '/main/empty')).toBeNull();
  });
});

describe('a workspace that has downloaded nothing yet', () => {
  // `cm workspace create` leaves a new workspace on /main at changeset 0, every repository's first, empty changeset.
  const NEW_WORKSPACE = { branch: '/main', loadedChangeset: 0 };
  const headOnly = (lines: string[]): void => {
    expect(lines).toEqual([branchHeadArgs('/main').join(' ')]);
  };

  it("checks where its branch head is and counts nothing: the history since changeset 0 is everything the first update brings", async () => {
    const { cm, lines } = fakeCmClient({ 'find changeset': formatOutput([432654]) });

    expect(await readIncomingSummary(cm, '/w', NEW_WORKSPACE)).toEqual({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 });
    headOnly(lines());
  });

  it("is up to date when its branch holds nothing either: a new repository's workspace", async () => {
    for (const head of ['', formatOutput([0])]) {
      const { cm, lines } = fakeCmClient({ 'find changeset': head });

      expect(await readIncomingSummary(cm, '/w', NEW_WORKSPACE)).toEqual({ branch: '/main', loadedChangeset: 0, headChangeset: 0, changesetCount: 0, countCapped: false, authors: [] });
      headOnly(lines());
    }
  });

  it('lists no changesets and diffs nothing for Incoming: never the whole repository as incoming files', async () => {
    const { cm, lines } = fakeCmClient({ 'find changeset': formatOutput([432654]) });

    const changes = await readIncomingChanges(cm, '/w', { selector: { kind: 'branch', name: '/main' }, loadedChangeset: 0, partial: false });

    expect(changes).toEqual({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 });
    headOnly(lines());
  });

  it('reads the same once its status header says where it stands', async () => {
    const { cm, lines } = fakeCmClient({ status: statusHeader('/main', { changeset: 0 }), 'find changeset': formatOutput([432654]) });

    expect(await readIncomingChanges(cm, '/w')).toEqual({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 });
    expect(lines().map((line) => line.split(' ').slice(0, 2).join(' '))).toEqual(['status --header', 'find changeset']);
  });

  it("is up to date in Incoming too when its branch holds nothing, with nothing to list", async () => {
    const { cm, lines } = fakeCmClient({ 'find changeset': '' });

    const changes = await readIncomingChanges(cm, '/w', { selector: { kind: 'branch', name: '/main' }, loadedChangeset: 0, partial: false });

    expect(changes).toMatchObject({ branch: '/main', changesetCount: 0, changesets: [], files: [], conflicts: [], blockedPaths: [] });
    headOnly(lines());
  });
});

describe('incoming off a branch', () => {
  // cm reports a workspace switched to shelve 3 as on changeset -3.
  const ON_SHELVE = statusHeader('3', { type: 'Shelve', changeset: -3, repository: 'sandbox' });

  it('asks the server nothing', async () => {
    const { cm, lines } = fakeCmClient();
    expect(await readIncomingSummary(cm, '/w', null)).toEqual({ branch: null, changesetCount: 0, countCapped: false, authors: [] });
    expect(lines()).toEqual([]);
  });

  it('on a shelve reads only the status: no changeset query starts from the shelve', async () => {
    const { cm, lines } = fakeCmClient({ status: ON_SHELVE });
    expect(await readChangesetIncomingChanges(cm, '/w')).toEqual({
      branch: null,
      changesetCount: 0,
      countCapped: false,
      authors: [],
      changesets: [],
      moreChangesets: false,
      files: [],
      conflicts: [],
      blockedPaths: [],
    });
    expect(lines().map((line) => line.split(' ')[0])).toEqual(['status']);
  });

  it.each([
    ['a changeset', statusHeader('12', { type: 'Changeset', changeset: -1, repository: 'sandbox' })],
    ['a label', statusHeader('v1', { type: 'Label', changeset: -1, repository: 'sandbox' })],
  ])('for a partial workspace on %s reads only the status: nothing comes in off a branch', async (_, header) => {
    const { cm, lines } = fakeCmClient({ status: header });
    expect(await readIncomingChanges(cm, '/w')).toMatchObject({ branch: null, changesets: [], files: [] });
    expect(lines().map((line) => line.split(' ')[0])).toEqual(['status']);
  });
});

describe('readChangesetIncomingChanges', () => {
  const branchMovedOn = (changesets: string) =>
    fakeCmClient({
      'status --header --xml': statusHeader('/main', { changeset: 41 }),
      'find changeset': changesets,
      'diff cs:41 cs:43': diffRecord('C', 'src/a.txt', { base: 10, revision: 20 }) + diffRecord('D', 'src/old.txt', { revision: 11 }),
      'status --controlledchanged --changed': pendingStatus('/work', change('CH', 'src/a.txt'), change('CH', 'src/old.txt')),
    });

  it('never makes a conflict of a file changed locally whose permissions alone changed on the branch: it has no content to merge', async () => {
    const { cm } = fakeCmClient({
      'status --header --xml': statusHeader('/main', { changeset: 41 }),
      'find changeset': changesetsFound('/main', { id: 43, owner: 'ana' }),
      'diff cs:41 cs:43': diffRecord('C', 'tools/build.sh', { revision: 20, permissions: ['-rw-r--r--', '-rwxr-xr-x'] }),
      'status --controlledchanged --changed': pendingStatus('/work', change('CH', 'tools/build.sh')),
    });

    expect((await readChangesetIncomingChanges(cm, '/work')).conflicts).toEqual([]);
  });

  it('reads what came in with one find, one diff from the loaded changeset to the head, and the local changes', async () => {
    const { cm, lines } = branchMovedOn(changesetsFound('/main', { id: 43, owner: 'ana' }, { id: 42, owner: 'bob' }));

    const changes = await readChangesetIncomingChanges(cm, '/work');

    expect(changes).toMatchObject({ branch: '/main', loadedChangeset: 41, headChangeset: 43, changesetCount: 2, countCapped: false, authors: ['ana', 'bob'], moreChangesets: false });
    expect(changes.conflicts.map((conflict) => conflict.path)).toEqual(['src/a.txt']);
    expect(changes.blockedPaths).toEqual(['src/old.txt']);
    expect(lines().filter((line) => line.startsWith('find'))).toEqual([
      foundLine(FOUND_CHANGESETS, `where changesetid > 41 and branch = '/main' order by changesetid desc limit ${INCOMING_CHANGESETS_PAGE + 1}`),
    ]);
  });

  it('reads only the newest page of changesets however many came in, and says older ones remain', async () => {
    const many = Array.from({ length: INCOMING_CHANGESETS_PAGE + 1 }, (_, index) => ({ id: 43 + INCOMING_CHANGESETS_PAGE - index, owner: 'ana' }));
    const { cm } = fakeCmClient({
      'status --header --xml': statusHeader('/main', { changeset: 41 }),
      'find changeset': changesetsFound('/main', ...many),
      [`diff cs:41 cs:${43 + INCOMING_CHANGESETS_PAGE}`]: diffRecord('C', 'src/a.txt', { base: 10, revision: 20 }),
      'status --controlledchanged --changed': pendingStatus('/work'),
    });

    const changes = await readChangesetIncomingChanges(cm, '/work');

    expect(changes.changesets).toHaveLength(INCOMING_CHANGESETS_PAGE);
    expect(changes).toMatchObject({ headChangeset: 43 + INCOMING_CHANGESETS_PAGE, changesetCount: INCOMING_CHANGESETS_PAGE, countCapped: true, moreChangesets: true });
  });

  it('asks nothing more once nothing came in', async () => {
    const { cm, lines } = branchMovedOn('');

    expect(await readChangesetIncomingChanges(cm, '/work')).toMatchObject({ changesetCount: 0, files: [], conflicts: [], blockedPaths: [] });
    expect(lines().some((line) => line.startsWith('diff'))).toBe(false);
  });
});

describe('readIncomingChanges', () => {
  describe('read-only xlinks the update moves', () => {
    // As in scripts/sandboxes/xlink-conflicts.sh: main moved the read-only xlink Packages/Shaders and the writable
    // Packages/Engine, whose file changed.
    const XLINKS_MOVED =
      diffRecord('C', 'Packages/Engine', { revision: -1, type: 'X' }) +
      diffRecord('C', 'Packages/Engine/Runtime/Legacy.cs', { base: 14, revision: 30, repository: 'engine@local' }) +
      diffRecord('C', 'Packages/Shaders', { revision: -1, type: 'X' }) +
      diffRecord('C', 'Packages/Shaders/Water/Water.shader', { base: 13, revision: 27, repository: 'shaders@local' });
    const PACKAGES_LISTED = formatOutput(
      ['Packages', '.'],
      ['Packages\\Engine', 'Engine -> wxlink -> / 3@engine@local'],
      ['Packages\\Shaders', 'Shaders -> xlink -> / 3@shaders@local'],
    );
    const movingXlinks = (...pending: ReturnType<typeof change>[]) =>
      fakeCmClient({
        'status --header --xml': statusHeader('/main', { changeset: 2 }),
        'find changeset': changesetsFound('/main', { id: 4, owner: 'ana' }),
        'diff cs:2 cs:4': XLINKS_MOVED,
        'status --controlledchanged --changed': pendingStatus('/work', ...pending),
        ls: PACKAGES_LISTED,
      });

    it('names them, read with one cm ls of their folders, and stops the update while anything is pending', async () => {
      const { cm, lines } = movingXlinks(change('CH', 'README.md'), change('CH', 'Packages/Shaders/Water/Water.shader'));

      const changes = await readIncomingChanges(cm, '/work');

      expect(changes).toMatchObject({
        readOnlyXlinks: ['Packages/Shaders'],
        readOnlyXlinkStop: { xlinks: ['Packages/Shaders'], changesInside: ['Packages/Shaders/Water/Water.shader'] },
      });
      expect(lines().filter((line) => line.startsWith('ls'))).toHaveLength(1);
    });

    it('stops nothing in a workspace with nothing pending', async () => {
      const { cm } = movingXlinks();

      const changes = await readIncomingChanges(cm, '/work');

      expect(changes).toMatchObject({ readOnlyXlinks: ['Packages/Shaders'] });
      expect(changes).not.toHaveProperty('readOnlyXlinkStop');
    });

    it("tells nothing when the folders can't be listed, rather than failing Incoming", async () => {
      const { cm } = fakeCmClient({
        'status --header --xml': statusHeader('/main', { changeset: 2 }),
        'find changeset': changesetsFound('/main', { id: 4, owner: 'ana' }),
        'diff cs:2 cs:4': XLINKS_MOVED,
        'status --controlledchanged --changed': pendingStatus('/work', change('CH', 'README.md')),
        ls: cmFails('Item /work/Packages not found.'),
      });

      const changes = await readIncomingChanges(cm, '/work');

      expect(changes).not.toHaveProperty('readOnlyXlinks');
      expect(changes).not.toHaveProperty('readOnlyXlinkStop');
    });

    it('lists nothing when no xlink moves', async () => {
      const { cm, lines } = fakeCmClient({
        'status --header --xml': statusHeader('/main', { changeset: 41 }),
        'find changeset': changesetsFound('/main', { id: 43, owner: 'ana' }),
        'diff cs:41 cs:43': diffRecord('C', 'src/a.txt', { base: 10, revision: 20 }),
        'status --controlledchanged --changed': pendingStatus('/work', change('CH', 'src/a.txt')),
      });

      await readIncomingChanges(cm, '/work');

      expect(lines().some((line) => line.startsWith('ls'))).toBe(false);
    });

    it('lists nothing for an update that merges: it uses only the conflicts and the blocked files', async () => {
      const { cm, lines } = movingXlinks(change('CH', 'README.md'));

      expect(await readChangesetIncomingChanges(cm, '/work')).not.toHaveProperty('readOnlyXlinks');
      expect(lines().some((line) => line.startsWith('ls'))).toBe(false);
    });
  });

  it('asks no status header when told where the workspace stands: the shared header already said', async () => {
    const { cm, lines } = fakeCmClient({
      'find changeset': changesetsFound('/main', { id: 43, owner: 'ana' }),
      'diff cs:41 cs:43': diffRecord('C', 'src/a.txt', { base: 10, revision: 20 }),
      'status --controlledchanged --changed': pendingStatus('/work', change('CH', 'src/a.txt')),
    });

    const changes = await readIncomingChanges(cm, '/work', { selector: { kind: 'branch', name: '/main' }, loadedChangeset: 41, partial: false });

    expect(changes).toMatchObject({ branch: '/main', headChangeset: 43, conflicts: [{ path: 'src/a.txt' }] });
    expect(lines().map((line) => line.split(' ').slice(0, 2).join(' '))).toEqual(['find changeset', 'diff cs:41', 'status --controlledchanged']);
  });
});

describe('a page of incoming changesets', () => {
  const request = { branch: '/main', loadedChangeset: 41, limit: 2 };

  it('reads the newest after the loaded one, one more than asked to tell whether older ones remain', async () => {
    const { cm, linesVia, lines } = fakeCmClient({ 'find changeset': changesetsFound('/main', { id: 45, owner: 'ana' }, { id: 44, owner: 'bob' }, { id: 43, owner: 'eve' }) });

    const page = await readIncomingChangesetPage(cm, '/w', request);

    expect(page.changesets.map((changeset) => changeset.id)).toEqual([45, 44]);
    expect(page.more).toBe(true);
    expect(linesVia('query')).toEqual([foundLine(FOUND_CHANGESETS, "where changesetid > 41 and branch = '/main' order by changesetid desc limit 3")]);
    expect(lines()).toHaveLength(1);
  });

  it('reads the ones older than a changeset for the next page, and the last says none remain', async () => {
    const { cm, lines } = fakeCmClient({ 'find changeset': changesetsFound('/main', { id: 43, owner: 'eve' }) });

    const page = await readIncomingChangesetPage(cm, '/w', { ...request, olderThan: 44 });

    expect(page).toMatchObject({ more: false });
    expect(page.changesets.map((changeset) => changeset.id)).toEqual([43]);
    expect(lines()).toEqual([foundLine(FOUND_CHANGESETS, "where changesetid > 41 and changesetid < 44 and branch = '/main' order by changesetid desc limit 3")]);
  });
});
