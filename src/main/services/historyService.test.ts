import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { HISTORY_RECORDS } from '../cm/itemHistory';
import { formatOutput, recordsOutput, UNITY_ORGANIZATION } from '../cm/testing/cmOutput';
import { cmFails, fakeCmClient, optionValue, type CmAnswer } from '../cm/testing/fakeCmClient';
import { contentHashOf } from '../files/WorkspaceCopies';
import { createContentService } from './contentService';
import { createHistoryService } from './historyService';
import { serviceContext } from './testing/serviceContext';

vi.mock('electron', () => ({ dialog: {}, shell: {} }));

const WORKSPACE = join(tmpdir(), 'wkspaces', 'game');
const README = join(WORKSPACE, 'README.md');

/** A revision of README.md as `cm history --format` prints it. */
const revision = (changeset: number, itemid: string | number = 7, server = 'local') => ({
  changesetid: changeset,
  'date:o': '2026-09-25T09:40:43.0000000+02:00',
  branch: '/main',
  owner: 'ana',
  comment: `Change ${changeset}`,
  repository: 'game',
  server,
  path: README,
  itemid,
  size: 42,
  datastatus: 'Available',
});

/** The `--format` the history asks of `cm history`. */
const HISTORY_FORMAT = '--format={changesetid}\u001f{date:o}\u001f{branch}\u001f{owner}\u001f{comment}\u001f{repository}\u001f{server}\u001f{path}\u001f{itemid}\u001f{size}\u001f{datastatus}\u001e';

const historyOutput = (...revisions: ReturnType<typeof revision>[]): string => recordsOutput(HISTORY_RECORDS, ...revisions);

function history(answers: Record<string, CmAnswer>) {
  const fake = fakeCmClient(answers);
  return { ...fake, service: createHistoryService(serviceContext(fake.cm), { apps: {} as never }) };
}

const TWO_REVISIONS: Record<string, CmAnswer> = {
  history: historyOutput(revision(1), revision(4)),
  'find revision': formatOutput([1, 15, -1, 'txt'], [4, 45, 15, 'txt']),
};

describe('file history', () => {
  it("names a Unity organization's revisions as cm does everywhere else, though cm history prints its id", async () => {
    const { service, lines } = history({
      history: historyOutput(revision(1, 7, UNITY_ORGANIZATION.byId), revision(4, 7, UNITY_ORGANIZATION.byId)),
      'find revision': formatOutput([1, 15, -1, 'txt'], [4, 45, 15, 'txt']),
      ls: formatOutput([45, `rep:game@${UNITY_ORGANIZATION.byName}`]),
    });

    const itemHistory = await service.forItem(workspacePlace(WORKSPACE), 'README.md');

    expect(itemHistory.revisions.map((item) => [item.repository, item.idSpec])).toEqual([
      ['game@AcmeStudio@unity', 'revid:45@game@AcmeStudio@unity'],
      ['game@AcmeStudio@unity', 'revid:15@game@AcmeStudio@unity'],
    ]);
    expect(lines().find((line) => line.startsWith('find revision'))).toContain("on repository 'game@AcmeStudio@unity'");
  });

  it("names a Unity organization's revisions after the revision the history starts from", async () => {
    const { service, lines } = history({
      history: historyOutput(revision(1, 7, UNITY_ORGANIZATION.byId), revision(4, 7, UNITY_ORGANIZATION.byId)),
      'find revision': formatOutput([1, 15, -1, 'txt'], [4, 45, 15, 'txt']),
    });

    const itemHistory = await service.forItem(workspacePlace(WORKSPACE), 'README.md', { revisionId: 45, repository: 'game@AcmeStudio@unity' });

    expect(itemHistory.revisions.map((item) => item.repository)).toEqual(['game@AcmeStudio@unity', 'game@AcmeStudio@unity']);
    expect(lines()).toHaveLength(2);
  });

  it("reads a workspace file's history with three quick commands: the history, its revision ids, and the one loaded", async () => {
    const { service, commands } = history({ ...TWO_REVISIONS, ls: formatOutput([45, 'rep:game@local', 'aGFzaA==', 42]) });

    const itemHistory = await service.forItem(workspacePlace(WORKSPACE), 'README.md');

    expect(commands.map(({ via, args }) => [via, args])).toEqual([
      ['query', ['ls', README, '--format={revid}\u001f{repspec}\u001f{hash}\u001f{size}\u001e', '--symlink']],
      ['query', ['history', README, '--moveddeleted', HISTORY_FORMAT, '--symlink']],
      ['query', ['find', 'revision', "where itemid = 7 on repository 'game@local'", '--format={changeset}\u001f{id}\u001f{parent}\u001f{type}\u001e', '--nototal']],
    ]);
    expect(itemHistory.revisions.map((item) => [item.changesetId, item.revisionId, item.parentRevisionId])).toEqual([
      [4, 45, 15],
      [1, 15, -1],
    ]);
    expect(itemHistory.workspaceRevisionId).toBe(45);
  });

  it("reads a revision's item by its id in its repository, which the workspace may not have", async () => {
    const { service, lines } = history(TWO_REVISIONS);

    const itemHistory = await service.forItem(workspacePlace(WORKSPACE), 'README.md', { revisionId: 45, repository: 'lib@local' });

    expect(lines()[0]).toBe(`history rev:revid:45@lib@local --moveddeleted ${HISTORY_FORMAT} --symlink`);
    expect(lines().some((line) => line.startsWith('ls'))).toBe(false);
    expect(itemHistory.workspaceRevisionId).toBeUndefined();
  });

  it("shows the history when the workspace can't tell its loaded revision", async () => {
    const { service } = history({ ...TWO_REVISIONS, ls: cmFails('Error: The item README.md is not in the workspace.') });

    const itemHistory = await service.forItem(workspacePlace(WORKSPACE), 'README.md');

    expect(itemHistory.revisions).toHaveLength(2);
    expect(itemHistory.workspaceRevisionId).toBeUndefined();
  });

  it('asks for no revision ids when the history has no revisions', async () => {
    const { service, lines } = history({ history: historyOutput(), ls: '' });

    expect((await service.forItem(workspacePlace(WORKSPACE), 'README.md')).revisions).toEqual([]);
    expect(lines().some((line) => line.startsWith('find'))).toBe(false);
  });
});

describe('a history whose comments hold control characters', () => {
  it("lists them, which cm history --xml can't print: its XML writer fails on the first one", async () => {
    // As cm answers: `--xml` exits 1 with what its XML writer says, `--format` prints the comment as it is.
    const records = historyOutput({ ...revision(12), branch: '/main/fix-build', comment: 'Fix the build\u0010: retry', size: 0 });
    const { service } = history({
      history: ({ args }) => (args.includes('--xml') ? cmFails("Error: There was an error generating the XML document.\n'\u0010', hexadecimal value 0x10, is an invalid character.") : records),
      'find revision': formatOutput([12, 15, -1, 'dir']),
      ls: formatOutput([15, 'rep:game@local']),
    });

    const { revisions } = await service.forItem(workspacePlace(WORKSPACE), 'README.md');

    expect(revisions).toMatchObject([{ changesetId: 12, revisionId: 15, comment: 'Fix the build\u0010: retry', itemType: 'directory' }]);
  });
});

describe("the workspace's revision in a history", () => {
  it('is read from the disk where the workspace holds it unchanged, and downloaded once it changed', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'history-wk-'));
    await writeFile(join(workspace, 'README.md'), '# Game\n');
    const fake = fakeCmClient({ ...TWO_REVISIONS, ls: formatOutput([45, 'rep:game@local', contentHashOf(Buffer.from('# Game\n')), 7]), cat: async ({ args }) => (await writeFile(optionValue(args, '--file=')!, 'downloaded'), '') });
    const context = serviceContext(fake.cm);
    await createHistoryService(context, { apps: {} as never }).forItem(workspacePlace(workspace), 'README.md');
    const content = createContentService(context);
    const workspaceRevision = { kind: 'revision' as const, revision: { revisionId: 45, repository: 'game@local' }, fileName: 'README.md' };

    expect((await content.read(workspacePlace(workspace), workspaceRevision)).text).toBe('# Game\n');
    expect(fake.ran('cat')).toBe(false);

    await writeFile(join(workspace, 'README.md'), '# Gamf\n');
    expect((await content.read(workspacePlace(workspace), workspaceRevision)).text).toBe('downloaded');
    expect(fake.ran('cat revid:45@game@local')).toBe(true);
  });

  it("downloads the history's other revisions with no listing of the file's folder: the history's cm ls said what the workspace holds there", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'history-wk-'));
    await writeFile(join(workspace, 'README.md'), '# Game\n');
    const fake = fakeCmClient({ ...TWO_REVISIONS, ls: formatOutput([45, 'rep:game@local', contentHashOf(Buffer.from('# Game\n')), 7]), cat: async ({ args }) => (await writeFile(optionValue(args, '--file=')!, 'older'), '') });
    const context = serviceContext(fake.cm);
    await createHistoryService(context, { apps: {} as never }).forItem(workspacePlace(workspace), 'README.md');
    const listedBefore = fake.lines().filter((line) => line.startsWith('ls')).length;

    await createContentService(context).read(workspacePlace(workspace), { kind: 'revision', revision: { revisionId: 15, repository: 'game@local' }, fileName: 'README.md' });

    expect(fake.lines().filter((line) => line.startsWith('ls'))).toHaveLength(listedBefore);
    expect(fake.ran('cat revid:15@game@local')).toBe(true);
  });
});

describe("the workspace's revision in a cloud repository's history", () => {
  it("is read from the disk though cm history prints the organization by its id: the history names it as cm ls does", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'history-cloud-wk-'));
    await writeFile(join(workspace, 'README.md'), '# Game\n');
    const fake = fakeCmClient({
      history: historyOutput(revision(1, 7, UNITY_ORGANIZATION.byId), revision(4, 7, UNITY_ORGANIZATION.byId)),
      'find revision': formatOutput([1, 15, -1, 'txt'], [4, 45, 15, 'txt']),
      ls: formatOutput([45, `rep:game@${UNITY_ORGANIZATION.byName}`, contentHashOf(Buffer.from('# Game\n')), 7]),
    });
    const context = serviceContext(fake.cm);
    const { revisions } = await createHistoryService(context, { apps: {} as never }).forItem(workspacePlace(workspace), 'README.md');
    const newest = revisions[0]!;

    const read = await createContentService(context).read(workspacePlace(workspace), { kind: 'revision', revision: { revisionId: newest.revisionId, repository: newest.repository }, fileName: 'README.md' });

    expect(read.text).toBe('# Game\n');
    expect(fake.ran('cat')).toBe(false);
  });
});

describe('revert', () => {
  it('reverts the file to its version in a changeset with one quick command', async () => {
    const { service, commands } = history({ revert: '' });

    await service.revertTo(WORKSPACE, ['README.md'], 4);

    expect(commands).toMatchObject([{ via: 'query', args: ['revert', `${README}#cs:4`], options: { cwd: WORKSPACE } }]);
  });

  it('reverts an asset and its Unity .meta with one command', async () => {
    const { service, commands } = history({ revert: '' });

    await service.revertTo(WORKSPACE, ['Assets/a.png', 'Assets/a.png.meta'], 4);

    expect(commands).toMatchObject([
      {
        via: 'query',
        args: ['revert', `${join(WORKSPACE, 'Assets', 'a.png')}#cs:4`, `${join(WORKSPACE, 'Assets', 'a.png.meta')}#cs:4`],
        options: { cwd: WORKSPACE },
      },
    ]);
  });
});

describe('history in a repository explored without a workspace', () => {
  it("starts from a revision, by the item it is of, outside every workspace: the commands name its repository", async () => {
    const { service, commands } = history(TWO_REVISIONS);

    const { revisions } = await service.forItem(repositoryPlace('game@local'), 'README.md', { revisionId: 45, repository: 'game@local' });

    expect(revisions).toHaveLength(2);
    expect(commands.map(({ args }) => args.slice(0, 2).join(' '))).toEqual(['history rev:revid:45@game@local', 'find revision']);
    expect(commands.every(({ options }) => options.outsideWorkspaces)).toBe(true);
  });

  it("can't start from a path, which names a workspace's file: a bug told as one", async () => {
    const { service, commands } = history(TWO_REVISIONS);

    await expect(service.forItem(repositoryPlace('game@local'), 'README.md')).rejects.toThrow('needs a workspace');
    expect(commands).toEqual([]);
  });
});
