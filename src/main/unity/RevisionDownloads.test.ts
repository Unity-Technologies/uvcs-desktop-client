import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catReadsOf, fakeCat } from '../cm/testing/fakeCat';
import { cmFails, fakeCmClient } from '../cm/testing/fakeCmClient';
import { formatOutput } from '../cm/testing/cmOutput';
import { WorkspaceCopies, type RevisionFile } from '../files/WorkspaceCopies';
import { repositoryPlace, workspacePlace, type Place } from '@shared/domain/place';
import { MAX_DOWNLOADED_AHEAD_BYTES } from '@shared/domain/unityAssets';
import { batchesOf, MAX_BATCH_BYTES, MAX_KEPT_BYTES, RevisionDownloads } from './RevisionDownloads';
import { pendingChangeHolder, type WindowHolder } from './DownloadClaims';

/** A page of a window, which holds what it reads. */
const HOLDER: WindowHolder = { kind: 'window', windowId: 1, generation: 0, scope: 'page' };

const md5 = (text: string) => createHash('md5').update(text).digest('base64');

/** The content of each revision on the server, by id. */
const SERVER: Record<number, string> = { 1: 'bark v1', 2: 'leaves v2', 3: 'moss v3' };

/** `cm cat` as `cm` does it, of the revisions on the server. */
const catAnswer = fakeCat((revisionSpec) => SERVER[Number(/^revid:(\d+)@/.exec(revisionSpec)?.[1])]);

const file = (revisionId: number, path = `Art/${revisionId}.png`, hash: string | null = null, size = -1): RevisionFile => ({ path, revision: { revisionId, repository: 'eco@local' }, hash, size });

async function setUp(maxKeptBytes?: number) {
  const workspace = await mkdtemp(join(tmpdir(), 'revisions-workspace-'));
  const sessions = await mkdtemp(join(tmpdir(), 'revisions-session-'));
  const fake = fakeCmClient({ cat: catAnswer });
  const downloads = new RevisionDownloads({ cm: fake.cm, tempFolder: sessions, pid: 100, isRunning: (pid) => pid === 200, ...(maxKeptBytes !== undefined && { maxKeptBytes }) });
  return { workspace, sessions, fake, downloads, text: async (read: Promise<Buffer>) => (await read).toString() };
}

describe('RevisionDownloads', () => {
  it('downloads the revisions asked at once in one cm cat, in a process of its own, and each only once', async () => {
    const { workspace, fake, downloads, text } = await setUp();
    expect(await Promise.all([text(downloads.read(workspacePlace(workspace), file(1), HOLDER)), text(downloads.read(workspacePlace(workspace), file(2), HOLDER)), text(downloads.read(workspacePlace(workspace), file(1), HOLDER))])).toEqual(['bark v1', 'leaves v2', 'bark v1']);
    expect(fake.commands.map((command) => [command.via, command.args.length])).toEqual([['execute', 3]]);
    expect(await text(downloads.read(workspacePlace(workspace), file(2), HOLDER))).toBe('leaves v2');
    expect(fake.commands).toHaveLength(1);
  });

  it("reads the workspace's file where it has the revision's content, and downloads it where it has another", async () => {
    const { workspace, fake, downloads, text } = await setUp();
    await mkdir(join(workspace, 'Art'));
    await writeFile(join(workspace, 'Art', 'same.png'), 'bark v1');
    await writeFile(join(workspace, 'Art', 'edited.png'), 'bark v9');
    expect(await text(downloads.read(workspacePlace(workspace), file(1, 'Art/same.png', md5('bark v1'), 7), HOLDER))).toBe('bark v1');
    expect(fake.commands).toEqual([]);
    expect(await text(downloads.read(workspacePlace(workspace), file(1, 'Art/edited.png', md5('bark v1'), 7), HOLDER))).toBe('bark v1');
    expect(fake.linesVia('execute')).toHaveLength(1);
  });

  it("reads a texture of a diff's side before (its hash unknown) from the disk where the workspace holds that revision unchanged", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'revisions-workspace-'));
    await mkdir(join(workspace, 'Art'));
    await writeFile(join(workspace, 'Art', 'bark.png'), 'bark v1');
    const fake = fakeCmClient({ ls: formatOutput(['Art/bark.png', 'bin', 1, md5('bark v1'), 7, 'rep:eco@local']), cat: catAnswer });
    const downloads = new RevisionDownloads({ cm: fake.cm, copies: new WorkspaceCopies({ cm: fake.cm }), tempFolder: await mkdtemp(join(tmpdir(), 'revisions-session-')), pid: 100, isRunning: () => false });

    expect((await downloads.read(workspacePlace(workspace), file(1, 'Art/bark.png'), HOLDER)).toString()).toBe('bark v1');
    expect(fake.lines().map((line) => line.split(' ')[0])).toEqual(['ls']);
  });

  it('fetches the revisions a reader will read a few at a time in one cm cat: the reads that follow download nothing', async () => {
    const { workspace, fake, downloads, text } = await setUp();
    const firstRead = text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    await Promise.all([downloads.fetch(workspacePlace(workspace), file(1), HOLDER), downloads.fetch(workspacePlace(workspace), file(2), HOLDER), downloads.fetch(workspacePlace(workspace), file(3), HOLDER)]);
    expect(await Promise.all([firstRead, text(downloads.read(workspacePlace(workspace), file(2), HOLDER)), text(downloads.read(workspacePlace(workspace), file(3), HOLDER))])).toEqual(['bark v1', 'leaves v2', 'moss v3']);
    expect(fake.commands.map((command) => [command.via, command.args.length])).toEqual([['execute', 4]]);
  });

  it('reads what was fetched with no more commands, and others asked together meanwhile in one cm cat', async () => {
    const { workspace, fake, downloads, text } = await setUp('bark v1'.length + 'leaves v2'.length + 'moss v3'.length);
    await downloads.fetch(workspacePlace(workspace), file(1), HOLDER);
    expect(await Promise.all([2, 3].map((id) => text(downloads.read(workspacePlace(workspace), file(id), HOLDER))))).toEqual(['leaves v2', 'moss v3']);
    expect(await text(downloads.read(workspacePlace(workspace), file(1), HOLDER))).toBe('bark v1');
    expect(fake.commands).toHaveLength(2);
  });

  it('downloads every revision in a repository explored without a workspace, outside every workspace, with no disk to look on', async () => {
    const { fake, downloads, text } = await setUp();
    const place = repositoryPlace('eco@local');
    expect(await Promise.all([text(downloads.read(place, file(1, 'Art/same.png', md5('bark v1'), 7), HOLDER)), text(downloads.read(place, file(2), HOLDER))])).toEqual(['bark v1', 'leaves v2']);
    expect(fake.commands.map((command) => [command.via, command.args.length, command.options])).toEqual([['execute', 3, { outsideWorkspaces: true, server: 'local' }]]);
  });

  it('keeps at least twice what one fetch may download ahead: what a look fetched is still kept as it reads it', () => {
    expect(MAX_DOWNLOADED_AHEAD_BYTES * 2).toBeLessThanOrEqual(MAX_KEPT_BYTES);
  });

  it('fails at once the reads of revisions whose fetch failed, never trying each again on its own', async () => {
    const { workspace, fake, downloads } = await setUp();
    const failing = [404, 405, 406].map((id) => file(id));
    await Promise.allSettled(failing.map((one) => downloads.fetch(workspacePlace(workspace), one, HOLDER)));
    const tried = fake.commands.length;
    const reads = await Promise.allSettled(failing.map((one) => downloads.read(workspacePlace(workspace), one, HOLDER)));
    expect(reads.map((read) => read.status)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(fake.commands).toHaveLength(tried);
    await Promise.allSettled([downloads.fetch(workspacePlace(workspace), failing[0]!, HOLDER)]);
    expect(fake.commands.length).toBeGreaterThan(tried);
  });

  it("fetches nothing the workspace's disk has, and fails a fetch as the read would", async () => {
    const { workspace, fake, downloads } = await setUp();
    await mkdir(join(workspace, 'Art'));
    await writeFile(join(workspace, 'Art', 'same.png'), 'bark v1');
    await downloads.fetch(workspacePlace(workspace), file(1, 'Art/same.png', md5('bark v1'), 7), HOLDER);
    expect(fake.commands).toEqual([]);
    await expect(downloads.fetch(workspacePlace(workspace), file(404), HOLDER)).rejects.toThrow('revid:404@eco@local');
  });

  it('tells each revision of a batch apart: one cm has not fails alone', async () => {
    const { workspace, downloads, text } = await setUp();
    const [found, gone] = await Promise.allSettled([text(downloads.read(workspacePlace(workspace), file(3), HOLDER)), text(downloads.read(workspacePlace(workspace), file(404), HOLDER))]);
    expect(found).toEqual({ status: 'fulfilled', value: 'moss v3' });
    expect(gone).toMatchObject({ status: 'rejected', reason: { message: expect.stringContaining('revid:404@eco@local') } });
  });

  it("keeps no file cut short by a cm cat that failed: one whose size or hash isn't the listed one goes", async () => {
    const { workspace, sessions, text } = await setUp();
    const cut = new RevisionDownloads({
      cm: fakeCmClient({
        cat: async ({ args }) => {
          for (const { target } of catReadsOf(args)) await writeFile(target, 'bark v');
          return cmFails('The connection was closed');
        },
      }).cm,
      tempFolder: sessions,
      pid: 100,
      isRunning: () => false,
    });
    await expect(cut.read(workspacePlace(workspace), file(1, 'Art/1.png', md5('bark v1'), 7), HOLDER)).rejects.toThrow('closed');
    // A whole one in the same failed command stays, its size and hash as listed.
    const whole = new RevisionDownloads({ cm: fakeCmClient({ cat: async ({ args }) => (await writeFile(catReadsOf(args)[0]!.target, 'bark v1'), cmFails('The connection was closed')) }).cm, tempFolder: sessions, pid: 100, isRunning: () => false });
    expect(await text(whole.read(workspacePlace(workspace), file(1, 'Art/1.png', md5('bark v1'), 7), HOLDER))).toBe('bark v1');
  });

  it('reads each revision of a batch bigger than what is kept: one let go meanwhile is downloaded again', async () => {
    const { workspace, downloads, text } = await setUp('leaves v2'.length);
    expect(await Promise.all([text(downloads.read(workspacePlace(workspace), file(1), HOLDER)), text(downloads.read(workspacePlace(workspace), file(2), HOLDER))])).toEqual(['bark v1', 'leaves v2']);
  });

  it("downloads again alone a revision a failed batch can't tell whole (its size and hash unknown)", async () => {
    const { workspace, fake, downloads, text } = await setUp();
    const [found] = await Promise.allSettled([text(downloads.read(workspacePlace(workspace), file(3), HOLDER)), text(downloads.read(workspacePlace(workspace), file(404), HOLDER))]);
    expect(found).toEqual({ status: 'fulfilled', value: 'moss v3' });
    expect(fake.commands.map((command) => catReadsOf(command.args).length)).toEqual([2, 1]);
  });

  it("downloads again, together in one more batch, the revisions a failed batch can't tell whole: never one process each", async () => {
    const { workspace, fake, downloads, text } = await setUp();
    const reads = [file(1), file(2), file(3), file(404)].map((asked) => text(downloads.read(workspacePlace(workspace), asked, HOLDER)));
    const results = await Promise.allSettled(reads);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected']);
    expect(fake.commands.map((command) => catReadsOf(command.args).length)).toEqual([4, 3]);
  });

  it('refuses unread a revision listed past what is read', async () => {
    const { workspace, fake, downloads } = await setUp();
    await expect(downloads.read(workspacePlace(workspace), file(1, 'Art/huge.psd', null, 200 * 1024 * 1024), HOLDER)).rejects.toThrow('too large');
    expect(fake.commands).toEqual([]);
  });

  it('makes its folder again when the OS cleaned it away during the session', async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    await text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    const [folder] = (await readdir(sessions)).filter((name) => name.startsWith('uvcs-revisions-100-'));
    await rm(join(sessions, folder!), { recursive: true });
    expect(await text(downloads.read(workspacePlace(workspace), file(1), HOLDER))).toBe('bark v1');
    expect(await text(downloads.read(workspacePlace(workspace), file(2), HOLDER))).toBe('leaves v2');
  });

  it("quits even when the folder can't be deleted (a file Windows holds): the next session deletes it", async () => {
    const { workspace, sessions, fake } = await setUp();
    const held = new RevisionDownloads({ cm: fake.cm, tempFolder: sessions, pid: 100, isRunning: () => false, removeFolder: () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); } });
    await held.read(workspacePlace(workspace), file(1), HOLDER);
    expect(() => held.dispose()).not.toThrow();
  });

  it('waits for every read asked at once to check the disk, so a slow check never splits the batch', async () => {
    const { workspace, fake, downloads, text } = await setUp();
    await mkdir(join(workspace, 'Art'), { recursive: true });
    // Same size as listed but other content: hashed (read in full) before it is known to need a download.
    await writeFile(join(workspace, 'Art', 'big.png'), Buffer.alloc(4 * 1024 * 1024, 1));
    const reads = [text(downloads.read(workspacePlace(workspace), file(2), HOLDER)), text(downloads.read(workspacePlace(workspace), file(1, 'Art/big.png', md5('bark v1'), 4 * 1024 * 1024), HOLDER))];
    await Promise.allSettled(reads);
    expect(fake.commands).toHaveLength(1);
  });

  it('keeps the latest downloads up to its size, downloading again one it let go', async () => {
    const { workspace, fake, downloads, text } = await setUp('bark v1'.length + 'leaves v2'.length);
    await text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    await text(downloads.read(workspacePlace(workspace), file(2), HOLDER));
    await text(downloads.read(workspacePlace(workspace), file(3), HOLDER));
    await text(downloads.read(workspacePlace(workspace), file(3), HOLDER));
    expect(fake.commands).toHaveLength(3);
    await text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    expect(fake.commands).toHaveLength(4);
  });

  it("deletes the folders a crashed session left before making its own, never another running app's, and its own as the app quits", async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    // Process 300 crashed; 200 is another app running now (a development build beside the installed one).
    await mkdir(join(sessions, 'uvcs-revisions-300-left'));
    await mkdir(join(sessions, 'uvcs-revisions-200-inUse'));
    await mkdir(join(sessions, 'uvcs-1E3ke9'));
    // At startup and on the first download at once: the folders left go first, then the session's own is made.
    const startup = downloads.removeLeftOvers();
    await text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    await startup;
    await downloads.removeLeftOvers();
    const folders = (await readdir(sessions)).sort();
    expect(folders).toEqual(['uvcs-1E3ke9', expect.stringMatching(/^uvcs-revisions-100-/), 'uvcs-revisions-200-inUse']);
    expect(await text(downloads.read(workspacePlace(workspace), file(1), HOLDER))).toBe('bark v1');

    downloads.dispose();
    expect(existsSync(join(sessions, folders[1]!))).toBe(false);
  });
});

describe('RevisionDownloads: kept while someone holds them', () => {
  const OTHER_PAGE: WindowHolder = { kind: 'window', windowId: 1, generation: 0, scope: 'other page' };
  /** The files in the session's downloads folder. */
  const downloaded = async (sessions: string) => {
    const [folder] = await readdir(sessions);
    return folder === undefined ? [] : readdir(join(sessions, folder));
  };

  it('deletes what a holder read once it lets go: read again, it downloads again', async () => {
    const { workspace, sessions, fake, downloads, text } = await setUp();
    await text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    expect(await downloaded(sessions)).toHaveLength(1);

    await downloads.endScope(1, 0, 'page');

    expect(await downloaded(sessions)).toEqual([]);
    expect(await text(downloads.read(workspacePlace(workspace), file(1), HOLDER))).toBe('bark v1');
    expect(fake.commands).toHaveLength(2);
  });

  it('keeps a revision two holders read until both let go of it', async () => {
    const { workspace, sessions, fake, downloads, text } = await setUp();
    await Promise.all([text(downloads.read(workspacePlace(workspace), file(1), HOLDER)), text(downloads.read(workspacePlace(workspace), file(1), OTHER_PAGE))]);

    await downloads.endScope(1, 0, 'page');
    expect(await text(downloads.read(workspacePlace(workspace), file(1), OTHER_PAGE))).toBe('bark v1');
    expect(fake.commands).toHaveLength(1);

    await downloads.endScope(1, 0, 'other page');
    expect(await downloaded(sessions)).toEqual([]);
  });

  it('deletes a download in flight once it lands when its holder let go meanwhile, still handing its read the bytes', async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    const read = text(downloads.read(workspacePlace(workspace), file(1), HOLDER));

    await downloads.endScope(1, 0, 'page');

    expect(await read).toBe('bark v1');
    expect(await downloaded(sessions)).toEqual([]);
  });

  it('keeps a download in flight that another holder asked for after the first let go', async () => {
    const { workspace, sessions, fake, downloads, text } = await setUp();
    const first = text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    await downloads.endScope(1, 0, 'page');
    const second = text(downloads.read(workspacePlace(workspace), file(1), OTHER_PAGE));

    expect(await Promise.all([first, second])).toEqual(['bark v1', 'bark v1']);
    expect(fake.commands).toHaveLength(1);
    expect(await downloaded(sessions)).toHaveLength(1);
  });

  it("deletes a pending change's revision before once its workspace loaded another for it", async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    const change = pendingChangeHolder(HOLDER, workspace, 'Art/bark.png');
    await text(downloads.read(workspacePlace(workspace), file(1, 'Art/bark.png'), change));

    await text(downloads.read(workspacePlace(workspace), file(2, 'Art/bark.png'), change));

    expect(await downloaded(sessions)).toHaveLength(1);
    expect(await text(downloads.read(workspacePlace(workspace), file(2, 'Art/bark.png'), change))).toBe('leaves v2');
  });

  it('deletes what was fetched ahead once its holder lets go', async () => {
    const { workspace, sessions, downloads } = await setUp();
    await downloads.fetch(workspacePlace(workspace), file(1), HOLDER);
    expect(await downloaded(sessions)).toHaveLength(1);

    await downloads.endScope(1, 0, 'page');

    expect(await downloaded(sessions)).toEqual([]);
  });

  it('leaves no claim for a read the disk served: what another holder downloads goes as that one lets go', async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    await mkdir(join(workspace, 'Art'));
    await writeFile(join(workspace, 'Art', 'same.png'), 'bark v1');
    await text(downloads.read(workspacePlace(workspace), file(1, 'Art/same.png', md5('bark v1'), 7), HOLDER));

    await text(downloads.read(repositoryPlace('eco@local'), file(1), OTHER_PAGE));
    await downloads.endScope(1, 0, 'other page');

    expect(await downloaded(sessions)).toEqual([]);
  });

  it("keeps nothing a holder made before its window closed reads after: a search stopped with the window, its batches landing", async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    await downloads.closeWindow(1);

    expect(await text(downloads.read(workspacePlace(workspace), file(1), HOLDER))).toBe('bark v1');
    await downloads.fetch(workspacePlace(workspace), file(2), HOLDER);

    expect(await downloaded(sessions)).toEqual([]);
  });

  it("keeps nothing a holder of a page before Reload reads after it, and what the new page reads", async () => {
    const { workspace, sessions, downloads, text } = await setUp();
    await downloads.startGeneration(1, 1);

    await text(downloads.read(workspacePlace(workspace), file(1), HOLDER));
    expect(await downloaded(sessions)).toEqual([]);
    await text(downloads.read(workspacePlace(workspace), file(1), { ...HOLDER, generation: 1 }));
    expect(await downloaded(sessions)).toHaveLength(1);
  });

  it("reads without waiting for another holder's files to be deleted", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'revisions-workspace-'));
    // A deletion that never ends, as a file Windows holds open may make one.
    const downloads = new RevisionDownloads({ cm: fakeCmClient({ cat: catAnswer }).cm, tempFolder: await mkdtemp(join(tmpdir(), 'revisions-session-')), pid: 100, isRunning: () => false, deleteFile: () => new Promise<void>(() => undefined) });
    await downloads.read(workspacePlace(workspace), file(1), HOLDER);
    void downloads.endScope(1, 0, 'page');

    expect((await downloads.read(workspacePlace(workspace), file(2), OTHER_PAGE)).toString()).toBe('leaves v2');
  });

  it('still keeps at most its size, whoever holds the downloads', async () => {
    const { workspace, sessions, downloads, text } = await setUp('bark v1'.length + 'leaves v2'.length);
    for (const id of [1, 2, 3]) await text(downloads.read(workspacePlace(workspace), file(id), HOLDER));

    expect(await downloaded(sessions)).toHaveLength(2);
  });
});

describe('RevisionDownloads.readSpec: a revision named by its spec alone', () => {
  /** A removed file's loaded revision, as `cm cat` reads it: its folder's path at its changeset. */
  const removed = (name: string) => ({ path: name, spec: `serverpath:/${name}#cs:2@eco@local`, repository: 'eco@local' });
  const SPEC_SERVER: Record<string, string> = { 'serverpath:/a.txt#cs:2@eco@local': 'alpha', 'serverpath:/b.txt#cs:2@eco@local': 'bravo' };

  async function setUpSpecs(maxKeptBytes?: number) {
    const sessions = await mkdtemp(join(tmpdir(), 'revisions-session-'));
    const fake = fakeCmClient({ cat: fakeCat((spec) => SPEC_SERVER[spec]) });
    const downloads = new RevisionDownloads({ cm: fake.cm, tempFolder: sessions, pid: 100, isRunning: () => false, ...(maxKeptBytes !== undefined && { maxKeptBytes }) });
    return { sessions, fake, downloads, place: workspacePlace('/w') };
  }

  it("downloads the specs asked at once in one cm cat into the session's folder, and reads them again with no command", async () => {
    const { sessions, fake, downloads, place } = await setUpSpecs();

    const read = await Promise.all([downloads.readSpec(place, removed('a.txt'), HOLDER), downloads.readSpec(place, removed('b.txt'), HOLDER)]);
    const again = await downloads.readSpec(place, removed('a.txt'), HOLDER);

    expect([...read, again].map(String)).toEqual(['alpha', 'bravo', 'alpha']);
    expect(fake.commands).toHaveLength(1);
    expect(catReadsOf(fake.commands[0]!.args).map(({ spec }) => spec)).toEqual(['serverpath:/a.txt#cs:2@eco@local', 'serverpath:/b.txt#cs:2@eco@local']);
    expect((await readdir(sessions)).length).toBe(1);
  });

  it('lets the oldest go past what is kept, as any download', async () => {
    const { fake, downloads, place } = await setUpSpecs(5);
    await downloads.readSpec(place, removed('a.txt'), HOLDER);
    await downloads.readSpec(place, removed('b.txt'), HOLDER);

    await downloads.readSpec(place, removed('b.txt'), HOLDER);
    await downloads.readSpec(place, removed('a.txt'), HOLDER);

    expect(catReadsOf(fake.commands.at(-1)!.args).map(({ spec }) => spec)).toEqual(['serverpath:/a.txt#cs:2@eco@local']);
    expect(fake.commands).toHaveLength(3);
  });

  it('fails a spec the server has no revision for', async () => {
    const { downloads, place } = await setUpSpecs();
    await expect(downloads.readSpec(place, removed('gone.txt'), HOLDER)).rejects.toThrow();
  });
});

describe('batchesOf', () => {
  const waiting = (revisionId: number, size: number, workspacePath = '/w', repository = 'eco@local', place: Place = workspacePlace(workspacePath)) => ({ place, target: `t${revisionId}`, cat: { spec: `revid:${revisionId}@${repository}`, repository }, file: { revision: { revisionId, repository }, size } });

  it('batches by workspace, by repository and by bytes, a revision past the limit alone', () => {
    const half = MAX_BATCH_BYTES / 2;
    const batches = batchesOf([waiting(1, half), waiting(2, half), waiting(3, 1), waiting(4, MAX_BATCH_BYTES * 2), waiting(5, 1, '/other'), waiting(6, 1, '/w', 'art@local')], '/tmp/s');
    expect(batches.map((batch) => batch.map((one) => one.file.revision.revisionId))).toEqual([[1, 2], [3], [4], [6], [5]]);
  });

  it('batches a repository explored without a workspace apart from a workspace on it', () => {
    const batches = batchesOf([waiting(1, 1), waiting(2, 1, '', 'eco@local', repositoryPlace('eco@local')), waiting(3, 1)], '/tmp/s');
    expect(batches.map((batch) => batch.map((one) => one.file.revision.revisionId))).toEqual([[1, 3], [2]]);
  });
});
