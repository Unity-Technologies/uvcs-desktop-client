import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The events sent to the window that asked (`sendEventsToCaller`). */
const sent = vi.hoisted(() => [] as unknown[][]);
vi.mock('../ipc/sendEvent', () => ({ sendEventsToCaller: () => (...args: unknown[]) => void sent.push(args) }));

import { createHash } from 'node:crypto';
import type { DiffEntry } from '@shared/domain/diff';
import type { FindInFilesRequest } from '@shared/domain/findInFiles';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { formatOutput } from '../cm/testing/cmOutput';
import { catReadsOf, fakeCat } from '../cm/testing/fakeCat';
import { cmFails, fakeCmClient, type CmAnswer } from '../cm/testing/fakeCmClient';
import { RevisionCat } from '../files/RevisionCat';
import { WorkspaceCopies } from '../files/WorkspaceCopies';
import { RevisionDownloads } from '../unity/RevisionDownloads';
import { createFindInFilesService } from './findInFilesService';

const md5 = (text: string) => createHash('md5').update(text).digest('base64');

/** Each revision's text on the server, by id. */
const SERVER: Record<number, string> = { 10: 'float speed;', 11: 'float speed = 2;', 20: 'int speed;', 21: 'int maxSpeed;' };

const ENTRIES: DiffEntry[] = [
  { status: 'changed', path: 'Assets/Player.cs', itemType: 'file', baseRevisionId: 10, revisionId: 11, repository: 'game@local' },
  { status: 'changed', path: 'Assets/Enemy.cs', itemType: 'file', baseRevisionId: 20, revisionId: 21, repository: 'game@local' },
];

const REQUEST: FindInFilesRequest = { query: 'speed', options: { matchCase: false, wholeWord: false, regex: false }, fileTypes: '', files: { kind: 'diff', entries: ENTRIES } };

/**
 * A workspace holding Player.cs at its revision after (11) unchanged, and Enemy.cs at its revision before (20), edited
 * since: `cm ls` of the two files says so, as cm prints it.
 */
async function setUp() {
  const workspace = await mkdtemp(join(tmpdir(), 'find-in-files-wk-'));
  await mkdir(join(workspace, 'Assets'));
  await writeFile(join(workspace, 'Assets', 'Player.cs'), SERVER[11]!);
  await writeFile(join(workspace, 'Assets', 'Enemy.cs'), 'edited');
  const ls = formatOutput(
    ['Assets/Player.cs', 'txt', 11, md5(SERVER[11]!), SERVER[11]!.length, 'rep:game@local'],
    ['Assets/Enemy.cs', 'txt', 20, md5(SERVER[20]!), SERVER[20]!.length, 'rep:game@local'],
  );
  const fake = fakeCmClient({ ls, cat: fakeCat((spec) => SERVER[Number(/^revid:(\d+)@/.exec(spec)?.[1])]) });
  const copies = new WorkspaceCopies({ cm: fake.cm });
  const downloads = new RevisionDownloads({ cm: fake.cm, copies, tempFolder: await mkdtemp(join(tmpdir(), 'find-in-files-session-')), pid: 100, isRunning: () => false });
  return { workspace, fake, service: serviceOver(fake.cm, copies, downloads) };
}

function serviceOver(cm: ReturnType<typeof fakeCmClient>['cm'], copies: WorkspaceCopies, downloads: RevisionDownloads) {
  return createFindInFilesService({ cm, revisionCat: new RevisionCat({ cm }), revisionDownloads: downloads, workspaceCopies: copies });
}

beforeEach(() => void sent.splice(0));

describe('Find in files, against cm', () => {
  it('asks the workspace about every file in one cm ls, reads its unchanged copy from the disk, and downloads the rest in one cm cat', async () => {
    const { workspace, fake, service } = await setUp();

    const outcome = await service.find(workspacePlace(workspace), REQUEST, 'search-1');

    expect(fake.commands.map(({ via, args }) => [via, args[0]])).toEqual([
      ['query', 'ls'],
      ['execute', 'cat'],
    ]);
    expect(catReadsOf(fake.commands[1]!.args).map(({ spec }) => spec).sort()).toEqual(['revid:10@game@local', 'revid:20@game@local', 'revid:21@game@local']);
    expect(outcome).toEqual({ progress: { total: 4, searched: 4, unread: 0, lines: 4 }, stopped: false, capped: false });
  });

  it('sends the window what it found, by its search', async () => {
    const { workspace, service } = await setUp();

    await service.find(workspacePlace(workspace), REQUEST, 'search-1');

    expect(sent.map(([name, payload]) => [name, (payload as { searchId: string }).searchId])).toEqual([['filesFound', 'search-1']]);
  });

  it('downloads nothing a second time: another search of the same diff reads what the first downloaded', async () => {
    const { workspace, fake, service } = await setUp();
    await service.find(workspacePlace(workspace), REQUEST, 'search-1');

    const outcome = await service.find(workspacePlace(workspace), { ...REQUEST, query: 'float' }, 'search-2');

    expect(fake.commands).toHaveLength(2);
    expect(outcome.progress).toMatchObject({ searched: 4, lines: 2 });
  });

  it('downloads every version in a repository explored without a workspace, naming its repository', async () => {
    const { fake, service } = await setUp();

    await service.find(repositoryPlace('game@local'), REQUEST, 'search-1');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['cat']);
    expect(catReadsOf(fake.commands[0]!.args)).toHaveLength(4);
  });

  it('stops a search it is asked to stop, resolving with what it found', async () => {
    const { workspace, service } = await setUp();

    const searching = service.find(workspacePlace(workspace), REQUEST, 'search-1');
    await service.stop('search-1');

    expect((await searching).stopped).toBe(true);
  });
});

describe('Find in files in Changes, against cm', () => {
  /** Each revision's text on the server, by its spec. */
  const LOADED: Record<string, string> = {
    'revid:10@game@local': 'float speed;',
    'revid:30@game@local': 'int bossSpeed;',
    'revid:40@game@local': 'var oldSpeed;',
    'serverpath:/README.md#cs:2@game@local': 'Speed matters.',
  };
  const change = (path: string, kinds: PendingChange['kinds'], more: Partial<PendingChange> = {}): PendingChange => ({ path, kinds, itemType: 'file', size: 0, lastModified: '', ...more });

  /**
   * A workspace with every kind of pending change: Player.cs edited (loaded at 10), Boss.cs checked out and edited
   * (checked out from 30), New.cs added, Same.cs checked out with no edits, Old.cs deleted from the disk (loaded at 40),
   * README.md removed with cm rm. `cm ls` and `cm fileinfo` answer as cm prints them.
   */
  async function setUpChanges({ listed, removed }: { listed?: CmAnswer; removed?: CmAnswer } = {}) {
    const workspace = await mkdtemp(join(tmpdir(), 'find-in-changes-wk-'));
    await mkdir(join(workspace, 'Assets'));
    await writeFile(join(workspace, 'Assets', 'Player.cs'), 'float speed = 2;');
    await writeFile(join(workspace, 'Assets', 'Boss.cs'), 'int bossSpeed = 3;');
    await writeFile(join(workspace, 'Assets', 'New.cs'), 'int newSpeed;');
    await writeFile(join(workspace, 'Assets', 'Same.cs'), 'int sameSpeed;');
    const ls = formatOutput(
      ['Assets/Player.cs', 'txt', 10, md5(LOADED['revid:10@game@local']!), 12, 'rep:game@local', 9],
      ['Assets/Boss.cs', 'txt', -1, md5('int bossSpeed = 3;'), 18, 'rep:game@local', 30],
      ['Assets/Old.cs', 'txt', 40, md5(LOADED['revid:40@game@local']!), 13, 'rep:game@local', -1],
    );
    const fileinfo = formatOutput(['/', '/', 'False', 'game@local', 11, 'dir'], ['/README.md', '/README.md', 'False', '', 2, 'txt']);
    const fake = fakeCmClient({ ls: listed ?? ls, fileinfo: removed ?? fileinfo, cat: fakeCat((spec) => LOADED[spec]) });
    const copies = new WorkspaceCopies({ cm: fake.cm });
    const downloads = new RevisionDownloads({ cm: fake.cm, copies, tempFolder: await mkdtemp(join(tmpdir(), 'find-in-changes-session-')), pid: 100, isRunning: () => false });
    return { workspace, fake, copies, service: serviceOver(fake.cm, copies, downloads) };
  }

  const CHANGES = [
    change('Assets/Player.cs', ['changed']),
    change('Assets/Boss.cs', ['checkedOut', 'changed']),
    change('Assets/New.cs', ['added']),
    change('Assets/Same.cs', ['checkedOut']),
    change('Assets/Old.cs', ['locallyDeleted']),
    change('README.md', ['deleted']),
  ];
  const changesRequest = (changes: PendingChange[]): FindInFilesRequest => ({ ...REQUEST, files: { kind: 'pendingChanges', changes } });

  it('asks which revisions were loaded in one cm ls, the removed files in one cm fileinfo, and downloads them in one cm cat each', async () => {
    const { workspace, fake, service } = await setUpChanges();

    const outcome = await service.find(workspacePlace(workspace), changesRequest(CHANGES), 'search-1');

    expect(fake.commands.map(({ args }) => args[0]).sort()).toEqual(['cat', 'cat', 'fileinfo', 'ls']);
    const catSpecs = fake.commands.filter(({ args }) => args[0] === 'cat').flatMap(({ args }) => catReadsOf(args).map(({ spec }) => spec));
    expect(catSpecs.sort()).toEqual(['revid:10@game@local', 'revid:30@game@local', 'revid:40@game@local', 'serverpath:/README.md#cs:2@game@local']);
    // Player and Boss in both versions, New and Same once, Old and README before alone.
    expect(outcome).toEqual({ progress: { total: 8, searched: 8, unread: 0, lines: 8 }, stopped: false, capped: false });
  });

  it('asks cm nothing for what is only on the disk: added files, a checkout with no edits', async () => {
    const { workspace, fake, service } = await setUpChanges();

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/New.cs', ['added']), change('Assets/Same.cs', ['checkedOut'])]), 'search-1');

    expect(fake.commands).toEqual([]);
    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 0, lines: 2 });
  });

  it('downloads nothing a second time: another search lists the revisions loaded again, and reads what the first downloaded, removed files too', async () => {
    const { workspace, fake, service } = await setUpChanges();
    await service.find(workspacePlace(workspace), changesRequest(CHANGES), 'search-1');
    const first = fake.commands.length;

    const outcome = await service.find(workspacePlace(workspace), { ...changesRequest(CHANGES), query: 'int' }, 'search-2');

    expect(fake.commands.slice(first).map(({ args }) => args[0])).toEqual(['ls']);
    expect(outcome.progress).toMatchObject({ searched: 8, unread: 0 });
  });

  it('asks again which revision a removed file was loaded from once the workspace changed', async () => {
    const { workspace, fake, service, copies } = await setUpChanges();
    const removed = [change('README.md', ['deleted'])];
    await service.find(workspacePlace(workspace), changesRequest(removed), 'search-1');
    copies.forgetListings(workspace);

    await service.find(workspacePlace(workspace), changesRequest(removed), 'search-2');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['fileinfo', 'cat', 'fileinfo']);
  });

  it("counts a removed file unread when cm fileinfo fails, searches the others, and asks again the next search", async () => {
    const { workspace, fake, service } = await setUpChanges({ removed: cmFails('Error: the server is unreachable.') });
    const changes = [change('README.md', ['deleted']), change('Assets/New.cs', ['added'])];

    const outcome = await service.find(workspacePlace(workspace), changesRequest(changes), 'search-1');
    await service.find(workspacePlace(workspace), changesRequest(changes), 'search-2');

    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 1, lines: 1 });
    expect(fake.commands.map(({ args }) => args[0])).toEqual(['fileinfo', 'fileinfo']);
  });

  it("asks a file moved on disk's loaded revision at its old path, as the workspace's tree has it", async () => {
    const { workspace, fake, service } = await setUpChanges({
      listed: formatOutput(['Assets/Old.cs', 'txt', 40, md5(LOADED['revid:40@game@local']!), 13, 'rep:game@local', -1]),
    });

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/New.cs', ['locallyMoved'], { oldPath: 'Assets/Old.cs' })]), 'search-1');

    const ls = fake.commands.find(({ args }) => args[0] === 'ls')!;
    expect(ls.args[1]).toBe(join(workspace, 'Assets', 'Old.cs'));
    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 0, lines: 2 });
  });

  it('counts a file gone from the disk since the changes were read as unread', async () => {
    const { workspace, service } = await setUpChanges();

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/Gone.cs', ['added'])]), 'search-1');

    expect(outcome.progress).toEqual({ total: 1, searched: 1, unread: 1, lines: 0 });
  });

  it('passes over a binary file, reading neither its version before nor its whole file', async () => {
    const { workspace, fake, service } = await setUpChanges({ listed: formatOutput(['Assets/Skin.png', 'bin', 12, md5('png'), 3, 'rep:game@local', -1]) });
    await writeFile(join(workspace, 'Assets', 'Skin.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00]));

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/Skin.png', ['changed'])]), 'search-1');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['ls']);
    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 0, lines: 0 });
  });
});
