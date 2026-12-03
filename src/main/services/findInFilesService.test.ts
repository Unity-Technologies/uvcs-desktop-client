import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The events sent to the window that asked (`sendEventsToCaller`). */
const sent = vi.hoisted(() => [] as unknown[][]);
vi.mock('../ipc/sendEvent', () => ({ sendEventsToCaller: () => (...args: unknown[]) => void sent.push(args) }));
vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }));

import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { readdir } from 'node:fs/promises';
import type { WebContents } from 'electron';
import type { DiffEntry } from '@shared/domain/diff';
import type { FindInFilesRequest } from '@shared/domain/findInFiles';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { formatOutput } from '../cm/testing/cmOutput';
import { catReadsOf, fakeCat } from '../cm/testing/fakeCat';
import { cmFails, fakeCmClient, type CmAnswer } from '../cm/testing/fakeCmClient';
import { WorkspaceCopies } from '../files/WorkspaceCopies';
import { RevisionDownloads } from '../unity/RevisionDownloads';
import { change as statusChange, pendingStatus } from '../cm/testing/cmOutput';
import { runForCaller } from '../ipc/caller';
import { createFindInFilesService } from './findInFilesService';
import { createPendingChangesService } from './pendingChangesService';
import type { SwitchContext } from './ServiceContext';
import { serviceContext } from './testing/serviceContext';
import { WindowDownloads } from './WindowDownloads';
import { inProcessMatcher } from '../findInFiles/LineMatcher';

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
async function setUp({ cat, maxKeptBytes, readsPerBatch }: { cat?: CmAnswer; maxKeptBytes?: number; readsPerBatch?: number } = {}) {
  const workspace = await mkdtemp(join(tmpdir(), 'find-in-files-wk-'));
  await mkdir(join(workspace, 'Assets'));
  await writeFile(join(workspace, 'Assets', 'Player.cs'), SERVER[11]!);
  await writeFile(join(workspace, 'Assets', 'Enemy.cs'), 'edited');
  const ls = formatOutput(
    ['Assets/Player.cs', 'txt', 11, md5(SERVER[11]!), SERVER[11]!.length, 'rep:game@local'],
    ['Assets/Enemy.cs', 'txt', 20, md5(SERVER[20]!), SERVER[20]!.length, 'rep:game@local'],
  );
  const fake = fakeCmClient({ ls, cat: cat ?? fakeCat((spec) => SERVER[Number(/^revid:(\d+)@/.exec(spec)?.[1])]) });
  const copies = new WorkspaceCopies({ cm: fake.cm });
  const sessions = await mkdtemp(join(tmpdir(), 'find-in-files-session-'));
  const downloads = new RevisionDownloads({ cm: fake.cm, copies, tempFolder: sessions, pid: 100, isRunning: () => false, ...(maxKeptBytes !== undefined && { maxKeptBytes }) });
  return { workspace, fake, sessions, ...serviceOver(fake.cm, copies, downloads, readsPerBatch) };
}

/** The service, and the windows' holders of what it downloads (`api.downloads.release`). */
function serviceOver(cm: ReturnType<typeof fakeCmClient>['cm'], copies: WorkspaceCopies, downloads: RevisionDownloads, readsPerBatch?: number) {
  const windowDownloads = new WindowDownloads(downloads);
  const service = createFindInFilesService({ cm, revisionDownloads: downloads, workspaceCopies: copies, windowDownloads, lineMatcher: inProcessMatcher }, { readsPerBatch });
  return { service, windowDownloads, downloads };
}

/** The files in the session's downloads folder. */
async function downloadedFiles(sessions: string): Promise<string[]> {
  const [folder] = await readdir(sessions);
  return folder === undefined ? [] : readdir(join(sessions, folder));
}

const catsOf = (fake: ReturnType<typeof fakeCmClient>) => fake.commands.filter(({ args }) => args[0] === 'cat');

/**
 * A `cm cat` that answers once let go (`answer`), from `serve`: what a search started is still downloading when the
 * test goes on. `asked` resolves as the command is sent.
 */
function heldCat(serve: CmAnswer) {
  let answer = (): void => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  let sent = (): void => undefined;
  const asked = new Promise<void>((resolve) => (sent = resolve));
  const cat: CmAnswer = async (command) => (sent(), await answered, typeof serve === 'function' ? serve(command) : serve);
  return { cat, asked, answer };
}

/**
 * A `cm cat` answering every revision asked (`SERVER`'s, else a line of its own), whose first command waits until let
 * go (`answer`). `asked` resolves as that first one is sent.
 */
function firstCatHeld() {
  let answer = (): void => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  let sent = (): void => undefined;
  const asked = new Promise<void>((resolve) => (sent = resolve));
  let calls = 0;
  const serve = fakeCat((spec) => {
    const id = Number(/^revid:(\d+)@/.exec(spec)?.[1]);
    return SERVER[id] ?? `float speed${id};`;
  });
  const cat: CmAnswer = async (command) => {
    if (calls++ === 0) {
      sent();
      await answered;
    }
    return serve(command);
  };
  return { cat, asked, answer };
}

/**
 * The versions a search reads per batch in a test that crosses batches: a few, so it downloads a few files. Every
 * download is a file written, read and deleted, which Windows' disk (and any antivirus) makes slow: at the app's
 * `READS_PER_BATCH`, three batches took half a second on Windows CI, and past five seconds on a slow run.
 */
const READS_PER_TEST_BATCH = 2;

/**
 * Files added by a diff, enough for three batches of `READS_PER_TEST_BATCH`. The first two are asked together and
 * downloaded in one `cm cat` (`firstCatHeld`'s first); the third is asked only once the first landed.
 */
const ADDED_IN_THREE_BATCHES: DiffEntry[] = Array.from({ length: 2 * READS_PER_TEST_BATCH + 1 }, (_, i) => ({
  status: 'added',
  path: `Assets/New${i}.cs`,
  itemType: 'file',
  baseRevisionId: -1,
  revisionId: 100 + i,
  repository: 'game@local',
}));

/** A window, as Electron's web contents tell they're gone. */
function fakeWindow(id: number) {
  return Object.assign(new EventEmitter(), { id, isDestroyed: () => false }) as unknown as WebContents & EventEmitter;
}

beforeEach(() => void sent.splice(0));

describe('Find in files, against cm', () => {
  it('asks the workspace about every file in one cm ls, reads its unchanged copy from the disk, and downloads the rest in one cm cat', async () => {
    const { workspace, fake, service } = await setUp();

    const outcome = await service.find(workspacePlace(workspace), REQUEST, 'search-1', 'page');

    expect(fake.commands.map(({ via, args }) => [via, args[0]])).toEqual([
      ['query', 'ls'],
      ['execute', 'cat'],
    ]);
    expect(catReadsOf(fake.commands[1]!.args).map(({ spec }) => spec).sort()).toEqual(['revid:10@game@local', 'revid:20@game@local', 'revid:21@game@local']);
    expect(outcome).toEqual({ progress: { total: 4, searched: 4, unread: 0, lines: 4 }, stopped: false, capped: false, fitsInDownloads: true });
  });

  it('sends the window what it found, by its search', async () => {
    const { workspace, service } = await setUp();

    await service.find(workspacePlace(workspace), REQUEST, 'search-1', 'page');

    expect(sent.map(([name, payload]) => [name, (payload as { searchId: string }).searchId])).toEqual([['filesFound', 'search-1']]);
  });

  it('downloads nothing a second time: another search of the same diff reads what the first downloaded', async () => {
    const { workspace, fake, service } = await setUp();
    await service.find(workspacePlace(workspace), REQUEST, 'search-1', 'page');

    const outcome = await service.find(workspacePlace(workspace), { ...REQUEST, query: 'float' }, 'search-2', 'page');

    expect(fake.commands).toHaveLength(2);
    expect(outcome.progress).toMatchObject({ searched: 4, lines: 2 });
  });

  it('downloads every version in a repository explored without a workspace, naming its repository', async () => {
    const { fake, service } = await setUp();

    await service.find(repositoryPlace('game@local'), REQUEST, 'search-1', 'page');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['cat']);
    expect(catReadsOf(fake.commands[0]!.args)).toHaveLength(4);
  });

  it("lets a search replaced as one types download on: the next search reads what it asked for, in its one cm cat", async () => {
    const held = heldCat(fakeCat((spec) => SERVER[Number(/^revid:(\d+)@/.exec(spec)?.[1])]));
    const { workspace, fake, service } = await setUp({ cat: held.cat });
    const first = service.find(workspacePlace(workspace), { ...REQUEST, query: 'spe' }, 'search-1', 'diff');
    await held.asked;

    await service.stop('search-1');
    const second = service.find(workspacePlace(workspace), REQUEST, 'search-2', 'diff');
    held.answer();

    expect((await first).stopped).toBe(true);
    expect((await second).progress).toMatchObject({ searched: 4, unread: 0, lines: 4 });
    expect(catsOf(fake)).toHaveLength(1);
  });

  it('says when the revisions a search downloaded are more than the downloads keep: searching again would download them again', async () => {
    // Player.cs after (11) is read from the workspace's disk: it counts for nothing.
    const downloadedBytes = [10, 20, 21].reduce((bytes, id) => bytes + SERVER[id]!.length, 0);
    const fits = await setUp({ maxKeptBytes: downloadedBytes });
    const past = await setUp({ maxKeptBytes: downloadedBytes - 1 });

    expect((await fits.service.find(workspacePlace(fits.workspace), REQUEST, 'search-1', 'diff')).fitsInDownloads).toBe(true);
    expect((await past.service.find(workspacePlace(past.workspace), REQUEST, 'search-1', 'diff')).fitsInDownloads).toBe(false);
  });

  it('stops a search it is asked to stop, resolving with what it found', async () => {
    const { workspace, service } = await setUp();

    const searching = service.find(workspacePlace(workspace), REQUEST, 'search-1', 'page');
    await service.stop('search-1');

    expect((await searching).stopped).toBe(true);
  });
});

describe("Find in files' downloads, kept while their page is open", () => {
  it('deletes what a page downloaded as it closes: opened again, it downloads again', async () => {
    const { workspace, fake, sessions, service, windowDownloads } = await setUp();
    await service.find(workspacePlace(workspace), REQUEST, 'search-1', 'diff');
    expect(await downloadedFiles(sessions)).toHaveLength(3);

    await windowDownloads.release('diff');
    expect(await downloadedFiles(sessions)).toEqual([]);
    await service.find(workspacePlace(workspace), REQUEST, 'search-2', 'diff');

    expect(catsOf(fake)).toHaveLength(2);
  });

  it('keeps nothing read for a page after it closed: a batch asked before, landing after', async () => {
    const { workspace, sessions, service, windowDownloads } = await setUp();
    await windowDownloads.release('diff');

    const late = await service.find(workspacePlace(workspace), REQUEST, 'search-1', 'diff');

    expect(late.progress).toMatchObject({ searched: 4, lines: 4 });
    expect(await downloadedFiles(sessions)).toEqual([]);
  });

  it("keeps a revision two pages read until both close: one closing never deletes the other's", async () => {
    const { workspace, fake, sessions, service, windowDownloads } = await setUp();
    await service.find(workspacePlace(workspace), REQUEST, 'search-1', 'changeset diff');
    await service.find(workspacePlace(workspace), REQUEST, 'search-2', 'review');

    await windowDownloads.release('changeset diff');
    await service.find(workspacePlace(workspace), REQUEST, 'search-3', 'review');
    expect(catsOf(fake)).toHaveLength(1);

    await windowDownloads.release('review');
    expect(await downloadedFiles(sessions)).toEqual([]);
  });

  it('keeps nothing of a batch asked after its page closed, while the search goes on to its end', async () => {
    const held = firstCatHeld();
    const { workspace, fake, sessions, service, windowDownloads } = await setUp({ cat: held.cat, readsPerBatch: READS_PER_TEST_BATCH });
    const searching = service.find(workspacePlace(workspace), { ...REQUEST, files: { kind: 'diff', entries: ADDED_IN_THREE_BATCHES } }, 'search-1', 'diff');
    await held.asked;

    // The window releases the page as it closes; the search's stop comes later, as its pane unmounts.
    await windowDownloads.release('diff');
    held.answer();

    expect((await searching).progress.searched).toBe(ADDED_IN_THREE_BATCHES.length);
    expect(catsOf(fake)).toHaveLength(2);
    expect(await downloadedFiles(sessions)).toEqual([]);
  });

  it('deletes everything a window held as it closes, and nothing another window holds', async () => {
    const { workspace, fake, service } = await setUp();
    const [closed, open] = [fakeWindow(1), fakeWindow(2)];
    await runForCaller(closed, () => service.find(workspacePlace(workspace), REQUEST, 'search-1', 'diff'));
    // Player.cs's version before (10): Enemy.cs is the closed window's alone.
    await runForCaller(open, () => service.find(workspacePlace(workspace), { ...REQUEST, files: { kind: 'diff', entries: [ENTRIES[0]!] } }, 'search-2', 'diff'));

    closed.emit('destroyed');
    await runForCaller(open, () => service.find(workspacePlace(workspace), REQUEST, 'search-3', 'diff'));

    expect(catReadsOf(catsOf(fake).at(-1)!.args).map(({ spec }) => spec).sort()).toEqual(['revid:20@game@local', 'revid:21@game@local']);
  });

  it('deletes everything a window held as its page loads again (Reload), and keeps what it reads after', async () => {
    const { workspace, fake, service } = await setUp();
    const window = fakeWindow(1);
    await runForCaller(window, () => service.find(workspacePlace(workspace), REQUEST, 'search-1', 'diff'));

    // A navigation that starts may be cancelled (unsaved edits asked about): only one done lets go.
    window.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
    await runForCaller(window, () => service.find(workspacePlace(workspace), REQUEST, 'search-2', 'diff'));
    expect(catsOf(fake)).toHaveLength(1);
    window.emit('did-navigate');
    await runForCaller(window, () => service.find(workspacePlace(workspace), REQUEST, 'search-3', 'diff'));
    window.emit('did-navigate-in-page');
    await runForCaller(window, () => service.find(workspacePlace(workspace), REQUEST, 'search-4', 'diff'));

    expect(catsOf(fake)).toHaveLength(2);
  });

  it('deletes a download in flight once it lands when its page closed meanwhile, still searching what it read', async () => {
    const held = heldCat(fakeCat((spec) => SERVER[Number(/^revid:(\d+)@/.exec(spec)?.[1])]));
    const { workspace, sessions, service, windowDownloads } = await setUp({ cat: held.cat });
    const searching = service.find(workspacePlace(workspace), REQUEST, 'search-1', 'diff');
    await held.asked;

    await windowDownloads.release('diff');
    held.answer();

    // A read resolves once what no one holds is deleted: the search's end is the downloads'.
    expect((await searching).progress).toMatchObject({ searched: 4, lines: 4 });
    expect(await downloadedFiles(sessions)).toEqual([]);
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
  async function setUpChanges({ listed, removed, status, cat }: { listed?: CmAnswer; removed?: CmAnswer; status?: (workspace: string) => CmAnswer; cat?: CmAnswer } = {}) {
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
    const fake = fakeCmClient({ ls: listed ?? ls, fileinfo: removed ?? fileinfo, cat: cat ?? fakeCat((spec) => LOADED[spec]), ...(status !== undefined && { status: status(workspace) }) });
    const copies = new WorkspaceCopies({ cm: fake.cm });
    const sessions = await mkdtemp(join(tmpdir(), 'find-in-changes-session-'));
    const downloads = new RevisionDownloads({ cm: fake.cm, copies, tempFolder: sessions, pid: 100, isRunning: () => false });
    const pendingChanges = createPendingChangesService(serviceContext(fake.cm, { revisionDownloads: downloads }), {} as SwitchContext);
    return { workspace, fake, copies, sessions, pendingChanges, ...serviceOver(fake.cm, copies, downloads) };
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

    const outcome = await service.find(workspacePlace(workspace), changesRequest(CHANGES), 'search-1', 'page');

    expect(fake.commands.map(({ args }) => args[0]).sort()).toEqual(['cat', 'cat', 'fileinfo', 'ls']);
    const catSpecs = fake.commands.filter(({ args }) => args[0] === 'cat').flatMap(({ args }) => catReadsOf(args).map(({ spec }) => spec));
    expect(catSpecs.sort()).toEqual(['revid:10@game@local', 'revid:30@game@local', 'revid:40@game@local', 'serverpath:/README.md#cs:2@game@local']);
    // Player and Boss in both versions, New and Same once, Old and README before alone.
    expect(outcome).toEqual({ progress: { total: 8, searched: 8, unread: 0, lines: 8 }, stopped: false, capped: false, fitsInDownloads: true });
  });

  it('deletes the versions before of the changes a check-in took, keeping those still pending', async () => {
    const { workspace, fake, sessions, service, pendingChanges, downloads } = await setUpChanges({ status: (workspace) => pendingStatus(workspace, statusChange('CO+CH', 'Assets/Boss.cs')) });
    await service.find(workspacePlace(workspace), changesRequest(CHANGES), 'search-1', 'changes');
    expect(await downloadedFiles(sessions)).toHaveLength(4);

    // Everything but Boss.cs checked in: the list read after it holds it alone.
    await pendingChanges.list(workspace, { detectLocalMoves: false, moveSimilarityPercent: 90, showPrivate: false, showIgnored: false, showCloaked: false, showHiddenChanged: false });
    // The list doesn't wait for the files it let go of: a release resolves once every deletion asked before it is done.
    await downloads.release(() => false);

    expect(await downloadedFiles(sessions)).toHaveLength(1);
    await service.find(workspacePlace(workspace), changesRequest([change('Assets/Boss.cs', ['checkedOut', 'changed'])]), 'search-2', 'changes');
    expect(catsOf(fake)).toHaveLength(2);
  });

  it('deletes a pending change’s version before once Changes lets go of it: the window left the workspace', async () => {
    const { workspace, sessions, service, windowDownloads } = await setUpChanges();
    await service.find(workspacePlace(workspace), changesRequest(CHANGES), 'search-1', 'changes');

    await windowDownloads.release('changes');

    expect(await downloadedFiles(sessions)).toEqual([]);
  });

  it("lets a search replaced as one types download on: the next search reads the versions before it asked for, in its one cm cat", async () => {
    const held = heldCat(fakeCat((spec) => LOADED[spec]));
    const { workspace, fake, service } = await setUpChanges({ cat: held.cat });
    const onDiskAndLoaded = CHANGES.filter(({ path }) => path !== 'README.md');
    const first = service.find(workspacePlace(workspace), { ...changesRequest(onDiskAndLoaded), query: 'spe' }, 'search-1', 'changes');
    await held.asked;

    await service.stop('search-1');
    const second = service.find(workspacePlace(workspace), changesRequest(onDiskAndLoaded), 'search-2', 'changes');
    held.answer();

    expect((await first).stopped).toBe(true);
    expect((await second).progress).toMatchObject({ searched: 7, unread: 0, lines: 7 });
    expect(catsOf(fake)).toHaveLength(1);
    expect(fake.commands.filter(({ args }) => args[0] === 'ls')).toHaveLength(1);
  });

  it('asks cm nothing for what is only on the disk: added files, a checkout with no edits', async () => {
    const { workspace, fake, service } = await setUpChanges();

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/New.cs', ['added']), change('Assets/Same.cs', ['checkedOut'])]), 'search-1', 'page');

    expect(fake.commands).toEqual([]);
    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 0, lines: 2 });
  });

  it('asks cm nothing a second time: another search reads what the first listed and downloaded, removed files too', async () => {
    const { workspace, fake, service } = await setUpChanges();
    await service.find(workspacePlace(workspace), changesRequest(CHANGES), 'search-1', 'page');
    const first = fake.commands.length;

    const outcome = await service.find(workspacePlace(workspace), { ...changesRequest(CHANGES), query: 'int' }, 'search-2', 'page');

    expect(fake.commands.slice(first)).toEqual([]);
    expect(outcome.progress).toMatchObject({ searched: 8, unread: 0 });
  });

  it("asks cm ls once for a change it can't list (not in the workspace's tree), not at every pause", async () => {
    const { workspace, fake, service } = await setUpChanges({ listed: cmFails('The item /Assets/Player.cs is not in the workspace tree.') });
    const changed = [change('Assets/Player.cs', ['changed'])];

    await service.find(workspacePlace(workspace), changesRequest(changed), 'search-1', 'changes');
    await service.find(workspacePlace(workspace), { ...changesRequest(changed), query: 'spe', onPause: true }, 'search-2', 'changes');

    expect(fake.commands.filter(({ args }) => args[0] === 'ls')).toHaveLength(1);
  });

  it("asks again, on Enter or an option, what cm ls failed to list: a failure never sticks", async () => {
    const { workspace, fake, service } = await setUpChanges({ listed: cmFails('The server is unreachable.') });
    const changed = [change('Assets/Player.cs', ['changed'])];

    await service.find(workspacePlace(workspace), changesRequest(changed), 'search-1', 'changes');
    await service.find(workspacePlace(workspace), { ...changesRequest(changed), onPause: true }, 'search-2', 'changes');
    await service.find(workspacePlace(workspace), changesRequest(changed), 'search-3', 'changes');

    expect(fake.commands.filter(({ args }) => args[0] === 'ls')).toHaveLength(2);
  });

  it('asks cm ls once for searches started together, as pauses close together start them', async () => {
    const { workspace, fake, service } = await setUpChanges();
    const changed = [change('Assets/Player.cs', ['changed'])];

    await Promise.all([
      service.find(workspacePlace(workspace), changesRequest(changed), 'search-1', 'changes'),
      service.find(workspacePlace(workspace), { ...changesRequest(changed), query: 'spe' }, 'search-2', 'changes'),
    ]);

    expect(fake.commands.filter(({ args }) => args[0] === 'ls')).toHaveLength(1);
  });

  it('lists the revisions loaded again once the workspace changed (a checkout, an edit, an operation)', async () => {
    const { workspace, fake, copies, service } = await setUpChanges();
    const changed = [change('Assets/Player.cs', ['changed'])];
    await service.find(workspacePlace(workspace), changesRequest(changed), 'search-1', 'page');
    copies.forgetListings(workspace);

    await service.find(workspacePlace(workspace), changesRequest(changed), 'search-2', 'page');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['ls', 'cat', 'ls']);
  });

  it('asks again which revision a removed file was loaded from once the workspace changed', async () => {
    const { workspace, fake, service, copies } = await setUpChanges();
    const removed = [change('README.md', ['deleted'])];
    await service.find(workspacePlace(workspace), changesRequest(removed), 'search-1', 'page');
    copies.forgetListings(workspace);

    await service.find(workspacePlace(workspace), changesRequest(removed), 'search-2', 'page');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['fileinfo', 'cat', 'fileinfo']);
  });

  it("counts a removed file unread when cm fileinfo fails, searches the others, and asks again the next search", async () => {
    const { workspace, fake, service } = await setUpChanges({ removed: cmFails('Error: the server is unreachable.') });
    const changes = [change('README.md', ['deleted']), change('Assets/New.cs', ['added'])];

    const outcome = await service.find(workspacePlace(workspace), changesRequest(changes), 'search-1', 'page');
    await service.find(workspacePlace(workspace), changesRequest(changes), 'search-2', 'page');

    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 1, lines: 1 });
    expect(fake.commands.map(({ args }) => args[0])).toEqual(['fileinfo', 'fileinfo']);
  });

  it("asks a file moved on disk's loaded revision at its old path, as the workspace's tree has it", async () => {
    const { workspace, fake, service } = await setUpChanges({
      listed: formatOutput(['Assets/Old.cs', 'txt', 40, md5(LOADED['revid:40@game@local']!), 13, 'rep:game@local', -1]),
    });

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/New.cs', ['locallyMoved'], { oldPath: 'Assets/Old.cs' })]), 'search-1', 'page');

    const ls = fake.commands.find(({ args }) => args[0] === 'ls')!;
    expect(ls.args[1]).toBe(join(workspace, 'Assets', 'Old.cs'));
    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 0, lines: 2 });
  });

  it('counts a file gone from the disk since the changes were read as unread', async () => {
    const { workspace, service } = await setUpChanges();

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/Gone.cs', ['added'])]), 'search-1', 'page');

    expect(outcome.progress).toEqual({ total: 1, searched: 1, unread: 1, lines: 0 });
  });

  it('passes over a binary file, reading neither its version before nor its whole file', async () => {
    const { workspace, fake, service } = await setUpChanges({ listed: formatOutput(['Assets/Skin.png', 'bin', 12, md5('png'), 3, 'rep:game@local', -1]) });
    await writeFile(join(workspace, 'Assets', 'Skin.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00]));

    const outcome = await service.find(workspacePlace(workspace), changesRequest([change('Assets/Skin.png', ['changed'])]), 'search-1', 'page');

    expect(fake.commands.map(({ args }) => args[0])).toEqual(['ls']);
    expect(outcome.progress).toEqual({ total: 2, searched: 2, unread: 0, lines: 0 });
  });
});
