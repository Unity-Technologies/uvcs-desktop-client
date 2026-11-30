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
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { formatOutput } from '../cm/testing/cmOutput';
import { catReadsOf, fakeCat } from '../cm/testing/fakeCat';
import { fakeCmClient } from '../cm/testing/fakeCmClient';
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
  return { workspace, fake, service: createFindInFilesService({ revisionDownloads: downloads, workspaceCopies: copies }) };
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
