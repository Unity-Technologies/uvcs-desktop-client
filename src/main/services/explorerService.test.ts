import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { deletionParentsReads, FOUND_CHANGESET_PARENTS } from '../cm/deletionParents';
import { ITEM_DETAILS, itemDetailsArgs } from '../cm/itemDetails';
import { formatOutput, recordsOutput, statusHeader } from '../cm/testing/cmOutput';
import { cmFails, fakeCmClient, type CmAnswer } from '../cm/testing/fakeCmClient';
import { TREE_ITEM_FORMAT, TREE_ITEMS } from '../cm/treeItems';
import { contentHashOf } from '../files/WorkspaceCopies';
import { cmHeaderReaders, WorkspaceHeaders } from '../workspace/WorkspaceHeaders';
import { createContentService } from './contentService';
import { createExplorerService } from './explorerService';
import { serviceContext } from './testing/serviceContext';

const WORKSPACE = join(tmpdir(), 'wkspaces', 'game');

function explorer(answers: Record<string, CmAnswer>) {
  const fake = fakeCmClient(answers);
  return { ...fake, service: createExplorerService(serviceContext(fake.cm, { headers: new WorkspaceHeaders(cmHeaderReaders(fake.cm)) })) };
}

const A_CS = {
  name: 'a.cs',
  wkpath: 'src/a.cs',
  size: 12,
  type: 'txt',
  changeset: 2,
  owner: 'ana',
  revid: 52,
  parentrevid: 37,
  itemid: 36,
  branch: '/main',
  'date:o': '2026-09-25T09:41:47.0000000+02:00',
} as const;

/** `cm ls src --format=TREE_ITEM_FORMAT`: the folder itself, then `a.cs` as `changed` changes it. */
const listing = (changed: Partial<Record<(typeof TREE_ITEMS.fields)[number], string | number>> = {}) =>
  recordsOutput(TREE_ITEMS, { name: '.', wkpath: 'src', type: 'dir', size: 0, revid: 1 }, { ...A_CS, ...changed });

/** `cm fileinfo src/a.cs --format=…` of `ITEM_DETAILS`. */
const FILEINFO = recordsOutput(ITEM_DETAILS, { ServerPath: '/src/a.cs', Status: 'controlled', RevisionChangeset: 2, Owner: 'ana', Hash: 'abc=', RepSpec: 'game@local' });

describe('browsing the workspace', () => {
  it('lists a folder of the workspace with one quick cm ls, links as themselves', async () => {
    const { service, commands } = explorer({ ls: listing() });

    const items = await service.listDirectory(WORKSPACE, 'src');

    expect(commands).toMatchObject([{ via: 'query', args: ['ls', join(WORKSPACE, 'src'), TREE_ITEM_FORMAT, '--symlink'], options: { cwd: WORKSPACE } }]);
    expect(items.map((item) => [item.path, item.revisionId])).toEqual([['src/a.cs', 52]]);
  });

  it("keeps each item's hash in the main process: the windows have no use for it", async () => {
    const { service } = explorer({ ls: listing({ hash: 'aGFzaA==' }) });

    const [item] = await service.listDirectory(WORKSPACE, 'src');

    expect(item).not.toHaveProperty('hash');
  });

  it("reads a revision Browse repository listed from the workspace's disk where it holds it unchanged", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'browse-wk-'));
    await mkdir(join(workspace, 'src'));
    await writeFile(join(workspace, 'src', 'a.cs'), 'class A {}\n');
    const listed = listing({ wkpath: '/src/a.cs', repspec: 'rep:game@local', hash: contentHashOf(Buffer.from('class A {}\n')), size: 11 });
    const fake = fakeCmClient({ ls: listed });
    const context = serviceContext(fake.cm);
    await createExplorerService(context).listRepositoryDirectory(workspacePlace(workspace), { kind: 'changeset', changeset: 12 }, 'src');

    const read = await createContentService(context).read(workspacePlace(workspace), { kind: 'revision', revision: { revisionId: 52, repository: 'game@local' }, fileName: 'src/a.cs' });

    expect(read.text).toBe('class A {}\n');
    expect(fake.ran('cat')).toBe(false);
  });

  it("lists a folder of a changeset's tree by its repository path", async () => {
    const { service, lines } = explorer({ ls: listing() });

    await service.listRepositoryDirectory(workspacePlace(WORKSPACE), { kind: 'changeset', changeset: 12 }, 'src');

    expect(lines()).toEqual([`ls /src --tree=cs:12 ${TREE_ITEM_FORMAT}`]);
  });

  it("lists a folder of a changeset's tree of a repository with no workspace, naming it, outside every workspace", async () => {
    const { service, commands } = explorer({ ls: listing() });

    await service.listRepositoryDirectory(repositoryPlace('game@local'), { kind: 'changeset', changeset: 12 }, 'src');

    expect(commands.map(({ args, options }) => [args.slice(0, 3), options])).toEqual([[['ls', '/src', '--tree=cs:12@game@local'], { outsideWorkspaces: true, server: 'local' }]]);
  });

  it("lists a folder of a branch's tree, as its head holds it, in the workspace and in a repository with none", async () => {
    const inWorkspace = explorer({ ls: listing() });
    const inRepository = explorer({ ls: listing() });

    await inWorkspace.service.listRepositoryDirectory(workspacePlace(WORKSPACE), { kind: 'branch', branch: '/main/task' }, 'src');
    await inRepository.service.listRepositoryDirectory(repositoryPlace('game@local'), { kind: 'branch', branch: '/main/task' }, 'src');

    expect(inWorkspace.lines()).toEqual([`ls /src --tree=br:/main/task ${TREE_ITEM_FORMAT}`]);
    expect(inRepository.commands.map(({ args }) => args[2])).toEqual(['--tree=br:/main/task@game@local']);
  });

  it("reads an item's details with one quick cm fileinfo", async () => {
    const { service, commands } = explorer({ fileinfo: FILEINFO });

    expect(await service.details(WORKSPACE, 'src/a.cs')).toMatchObject({ serverPath: '/src/a.cs', loadedChangeset: 2, repository: 'game@local' });
    expect(commands).toMatchObject([{ via: 'query', readsRecords: true, args: itemDetailsArgs(join(WORKSPACE, 'src', 'a.cs')), options: { cwd: WORKSPACE } }]);
  });

  it("reads the details of an item whose path and owner hold a control character, which cm can't print as XML", async () => {
    const { service } = explorer({
      fileinfo: ({ args }) =>
        args.includes('--xml')
          ? cmFails("Error: There was an error generating the XML document. '\u0010', hexadecimal value 0x10, is an invalid character.")
          : formatOutput(['/src/odd\u0010name.cs', 'controlled', 2, 'ana\u0010', 'abc=', 'game@local', '', '', '']),
    });

    expect(await service.details(WORKSPACE, 'src/odd\u0010name.cs')).toMatchObject({ serverPath: '/src/odd\u0010name.cs', owner: 'ana\u0010', loadedChangeset: 2 });
  });
});

describe('changing the workspace', () => {
  it('creates a file, with the folders typed along with its name, and adds it', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'explorer-wk-'));
    const { service, lines } = explorer({ add: '' });

    await service.create(workspace, 'docs/intro.md', 'file');

    expect(await readFile(join(workspace, 'docs', 'intro.md'), 'utf8')).toBe('');
    expect(lines()).toEqual([`add --coparent ${join(workspace, 'docs', 'intro.md')}`]);
  });

  it('creates and adds a folder', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'explorer-wk-'));
    const { service, lines } = explorer({ add: '' });

    await service.create(workspace, 'Assets', 'directory');

    expect(existsSync(join(workspace, 'Assets'))).toBe(true);
    expect(lines()).toEqual([`add --coparent ${join(workspace, 'Assets')}`]);
  });

  it('never overwrites a file that exists, and adds nothing then', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'explorer-wk-'));
    await writeFile(join(workspace, 'a.cs'), 'mine');
    const { service, commands } = explorer({ add: '' });

    await expect(service.create(workspace, 'a.cs', 'file')).rejects.toThrow();
    expect(await readFile(join(workspace, 'a.cs'), 'utf8')).toBe('mine');
    expect(commands).toEqual([]);
  });

  it('restores deleted items with one quick cm undelete each, which CmClient runs as a process: it downloads', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'explorer-wk-'));
    await mkdir(join(workspace, 'notes'));
    const { service, commands } = explorer({ 'status --header': statusHeader('/main', { repository: 'game' }), undelete: '' });

    const outcome = await service.restoreDeleted(
      workspace,
      [
        { revision: { revisionId: 24, repository: 'game@local' }, path: 'docs' },
        { revision: { revisionId: 16, repository: 'game@local' }, path: 'notes/Café menú.txt' },
      ],
      'op-1',
    );

    expect(commands.map(({ via, args }) => ({ via, args }))).toEqual([
      // The workspace's repository, a local read the window's info shares: cm finds the bare id only there.
      { via: 'query', args: ['status', '--header', '--xml'] },
      { via: 'query', args: ['undelete', 'revid:24', join(workspace, 'docs')] },
      { via: 'query', args: ['undelete', 'revid:16', join(workspace, 'notes', 'Café menú.txt')] },
    ]);
    expect(outcome).toEqual({ restored: 2, total: 2 });
  });

  it('restores deletions listed alone from the changesets before them, read with one quick cm find for all', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'explorer-wk-'));
    await mkdir(join(workspace, 'src'));
    const parents = recordsOutput(FOUND_CHANGESET_PARENTS, { changesetid: 12, parent: 9 }, { changesetid: 13, parent: 12 }, { changesetid: 14, parent: 13 });
    const { service, commands } = explorer({ 'status --header': statusHeader('/main', { repository: 'game' }), 'find changeset': parents, undelete: '' });

    const outcome = await service.restoreDeleted(
      workspace,
      [
        { revision: { itemId: 87, deletedIn: 14, repository: 'game@local' }, path: 'src/Enemy.cs' },
        { revision: { itemId: 48, deletedIn: 12, repository: 'game@local' }, path: 'docs' },
      ],
      'op-1',
    );

    expect(commands.map(({ via, args }) => ({ via, args }))).toEqual([
      { via: 'query', args: ['status', '--header', '--xml'] },
      { via: 'query', args: deletionParentsReads([14, 12])[0] },
      { via: 'query', args: ['undelete', 'itemid:87#cs:13', join(workspace, 'src', 'Enemy.cs')] },
      { via: 'query', args: ['undelete', 'itemid:48#cs:9', join(workspace, 'docs')] },
    ]);
    expect(outcome).toEqual({ restored: 2, total: 2 });
  });

  it("refuses a revision of another repository than the workspace's, whatever the window asks", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'explorer-wk-'));
    const { service, ran } = explorer({ 'status --header': statusHeader('/main', { repository: 'game' }) });

    const outcome = await service.restoreDeleted(workspace, [{ revision: { revisionId: 24, repository: 'thirdparty@local' }, path: 'lib' }], 'op-1');

    expect(outcome).toEqual({ restored: 0, total: 1, refused: expect.objectContaining({ kind: 'otherRepository', path: 'lib' }) });
    expect(ran('undelete')).toBe(false);
  });

  it('adds folders with everything in them, and changes revision types, with one command for all the items', async () => {
    const { service, lines } = explorer({ add: '', changerevisiontype: '' });

    await service.addRecursive(WORKSPACE, ['Assets', 'Docs']);
    await service.changeRevisionType(WORKSPACE, ['a.png', 'b.png'], 'bin');

    expect(lines()).toEqual([
      `add -R --coparent ${join(WORKSPACE, 'Assets')} ${join(WORKSPACE, 'Docs')}`,
      `changerevisiontype ${join(WORKSPACE, 'a.png')} ${join(WORKSPACE, 'b.png')} --type=bin`,
    ]);
  });
});
