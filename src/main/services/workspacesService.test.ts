import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';
import type { OperationProgress } from '@shared/domain/operation';
import { loadedItemsArgs } from '../cm/loadedItems';
import { statusRecordsArgs } from '../cm/pendingChangesRecords';
import { change, formatOutput, machineReadableStatusHeader, pendingStatus, statusHeader, UNITY_ORGANIZATION } from '../cm/testing/cmOutput';
import { cmFails, fakeCmClient, runsUntilCancelled, type CmAnswer } from '../cm/testing/fakeCmClient';
import { fileUpdateCommand, updateCommand } from '../cm/updateArgs';
import { runForCaller } from '../ipc/caller';
import { OperationTracker } from '../operations/OperationTracker';
import { memorySettings } from '../settings/testing/memorySettings';
import type { WorkspaceWatchers } from '../watch/WorkspaceWatchers';
import type { WorkspaceWindows } from '../window/WorkspaceWindows';
import { cmHeaderReaders, WorkspaceHeaders } from '../workspace/WorkspaceHeaders';
import type { SwitchContext } from './ServiceContext';
import { serviceContext } from './testing/serviceContext';
import { createWorkspacesService } from './workspacesService';

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }));

const WORKSPACE = join(tmpdir(), 'wkspaces', 'game');

const STATUS_HEADER = statusHeader('/main/task1', { changeset: 12, repository: 'game' });

function workspaces(answers: Record<string, CmAnswer>, watchers?: Partial<WorkspaceWatchers>, windows?: Partial<WorkspaceWindows>) {
  const fake = fakeCmClient(answers);
  const headers = new WorkspaceHeaders(cmHeaderReaders(fake.cm));
  /** The progress the service's operations reported. */
  const progress: OperationProgress[] = [];
  const operations = new OperationTracker((_id, report) => progress.push(report), () => undefined);
  const context = serviceContext(fake.cm, { operations, headers, settings: memorySettings(), watchers: watchers as WorkspaceWatchers, windows: { workspaceShown: () => undefined, ...windows } as WorkspaceWindows });
  /** The workspaces the service said changed kind (`tellKindChanged`). */
  const kindChanges: string[] = [];
  const service = createWorkspacesService(context, {} as SwitchContext, (workspacePath) => kindChanges.push(workspacePath));
  return { ...fake, operations, progress, service, kindChanges };
}

const WORKSPACE_NAMES = { getworkspacefrompath: formatOutput(['game', 'a0411612', 'regular', 'static']) };
const PARTIAL_WORKSPACE_NAMES = { getworkspacefrompath: formatOutput(['game', 'a0411612', 'partial', 'static']) };

describe('workspace list', () => {
  it('lists the workspaces with one local read in any directory, each folder once', async () => {
    const { service, commands } = workspaces({
      'workspace list': formatOutput(['game', WORKSPACE, 'g1'], ['game-copy', WORKSPACE, 'g2'], ['tools', join(tmpdir(), 'tools'), 'g3']),
    });

    expect(await service.list()).toEqual([
      { name: 'game-copy', path: WORKSPACE, guid: 'g2' },
      { name: 'tools', path: join(tmpdir(), 'tools'), guid: 'g3' },
    ]);
    expect(commands).toMatchObject([{ via: 'query', args: ['workspace', 'list', '--format={wkname}\u001f{path}\u001f{wkid}\u001e'], options: { anyDirectory: true } }]);
  });
});

describe('workspace info', () => {
  it('tells what the workspace is loaded from, its name and its kind with two local reads', async () => {
    const { service, lines } = workspaces({ status: STATUS_HEADER, ...WORKSPACE_NAMES });

    expect(await service.info(WORKSPACE)).toEqual({
      name: 'game',
      path: WORKSPACE,
      repository: 'game@local',
      repositoryName: 'game',
      server: 'local',
      selector: { kind: 'branch', name: '/main/task1' },
      loadedChangeset: 12,
      kind: 'standard',
    });
    expect(lines().map((line) => line.split(' ')[0])).toEqual(['status', 'getworkspacefrompath']);
  });

  it("names a Unity organization's server as cm does everywhere else, though the header prints its id", async () => {
    const { service, commands } = workspaces({
      'status --header --xml': statusHeader('/main/task1', { changeset: 12, repository: 'game', server: UNITY_ORGANIZATION.byId }),
      'status --header --machinereadable': machineReadableStatusHeader('game', UNITY_ORGANIZATION.byName, 12),
      ...WORKSPACE_NAMES,
    });

    expect(await service.info(WORKSPACE)).toEqual({
      name: 'game',
      path: WORKSPACE,
      repository: 'game@AcmeStudio@unity',
      repositoryName: 'game',
      server: 'AcmeStudio@unity',
      selector: { kind: 'branch', name: '/main/task1' },
      loadedChangeset: 12,
      kind: 'standard',
    });
    // Only an id asks the machine-readable header, a local read in the workspace's own sessions.
    expect(commands.filter(({ args }) => args.includes('--machinereadable'))).toMatchObject([
      { via: 'query', args: ['status', '--header', '--machinereadable', '--compact', '--fieldseparator=|', WORKSPACE], options: { cwd: WORKSPACE } },
    ]);
  });

  it("still opens a Unity organization's workspace when cm can't name its server, keeping the id rather than a guess", async () => {
    for (const machineReadable of [cmFails('The workspace is locked.'), machineReadableStatusHeader('game', UNITY_ORGANIZATION.byId, 12)]) {
      const { service } = workspaces({
        'status --header --xml': statusHeader('/main/task1', { changeset: 12, repository: 'game', server: UNITY_ORGANIZATION.byId }),
        'status --header --machinereadable': machineReadable,
        ...WORKSPACE_NAMES,
      });

      expect(await service.info(WORKSPACE)).toMatchObject({
        repository: `game@${UNITY_ORGANIZATION.byId}`,
        server: UNITY_ORGANIZATION.byId,
        selector: { kind: 'branch', name: '/main/task1' },
        loadedChangeset: 12,
      });
    }
  });

  it('renames the workspace by its current name, read alone, and reads its name again afterwards', async () => {
    const { service, lines } = workspaces({ status: STATUS_HEADER, ...WORKSPACE_NAMES, 'workspace rename': '' });

    await service.rename(WORKSPACE, 'game-2');
    await service.info(WORKSPACE);

    expect(lines().map((line) => line.split(' ').slice(0, 2).join(' '))).toEqual([
      `getworkspacefrompath ${WORKSPACE}`,
      'workspace rename',
      'status --header',
      `getworkspacefrompath ${WORKSPACE}`,
    ]);
    expect(lines()[1]).toBe('workspace rename game game-2');
  });

  it('tells a dynamic workspace from a partial one', async () => {
    for (const [type, dynamic, kind] of [['partial', 'static', 'partial'], ['regular', 'dynamic', 'dynamic']]) {
      const { service } = workspaces({ status: STATUS_HEADER, getworkspacefrompath: formatOutput(['game', 'a0411612', type!, dynamic!]) });

      expect(await service.info(WORKSPACE)).toMatchObject({ kind });
    }
  });
});

describe('creating a workspace', () => {
  async function emptyFolder(): Promise<string> {
    return join(await mkdtemp(join(tmpdir(), 'new-wk-')), 'game');
  }

  it('creates the workspace and returns it as listed', async () => {
    const path = await emptyFolder();
    const { service, lines } = workspaces({ 'workspace create': '', 'workspace list': formatOutput(['game', path, 'g1']) });

    expect(await service.create({ name: 'game', path, repository: 'game@local' })).toEqual({ name: 'game', path, guid: 'g1' });
    expect(lines()[0]).toBe(`workspace create game ${path} game@local`);
  });

  it('creates a regular workspace in a pooled shell, naming its repository', async () => {
    const path = await emptyFolder();
    const { service, commands } = workspaces({ 'workspace create': '', 'workspace list': formatOutput(['game', path, 'g1']) });

    await service.create({ name: 'game', path, repository: 'game@local' });
    expect(commands[0]).toMatchObject({ via: 'query', args: ['workspace', 'create', 'game', path, 'game@local'] });
  });

  it('creates a dynamic workspace in a process, since cm waits for it to be mounted, loading /main of its repository', async () => {
    const path = await emptyFolder();
    const { service, commands } = workspaces({ 'workspace create': '', 'workspace list': formatOutput(['game', path, 'g1']) });

    expect(await service.create({ name: 'game', path, repository: 'game@local', kind: 'dynamic' })).toEqual({ name: 'game', path, guid: 'g1' });
    expect(commands[0]).toMatchObject({ via: 'execute', args: ['workspace', 'create', 'game', path, '--dynamic', '--tree=br:/main@game@local'] });
  });

  it('fails as cm reported when a dynamic workspace is not created, and lists nothing after it', async () => {
    const path = await emptyFolder();
    const { service, lines } = workspaces({ 'workspace create': cmFails('Error: The workspace could not be mounted.') });

    await expect(service.create({ name: 'game', path, repository: 'game@local', kind: 'dynamic' })).rejects.toThrow('The workspace could not be mounted.');
    expect(lines()).toEqual([`workspace create game ${path} --dynamic --tree=br:/main@game@local`]);
  });

  it("fails when the new workspace isn't listed", async () => {
    const path = await emptyFolder();
    const { service } = workspaces({ 'workspace create': '', 'workspace list': '' });

    await expect(service.create({ name: 'game', path, repository: 'game@local' })).rejects.toThrow('Workspace game was not found after creating it.');
  });

  it('discarding a new workspace deletes the folder it was created in', async () => {
    const path = await emptyFolder();
    const { service, lines } = workspaces({
      'workspace create': async () => {
        await mkdir(path);
        return '';
      },
      'workspace list': formatOutput(['game', path, 'g1']),
      'workspace delete': '',
    });

    await service.create({ name: 'game', path, repository: 'game@local' });
    await service.discardNew(path);

    expect(lines().at(-1)).toBe(`workspace delete ${path}`);
    expect(existsSync(path)).toBe(false);
  });

  it("discarding a workspace keeps a folder it didn't create: one that held files already", async () => {
    const path = await emptyFolder();
    await mkdir(path);
    await writeFile(join(path, 'notes.txt'), 'mine');
    const { service } = workspaces({ 'workspace create': '', 'workspace list': formatOutput(['game', path, 'g1']), 'workspace delete': '' });

    await service.create({ name: 'game', path, repository: 'game@local' });
    await service.discardNew(path);

    expect(existsSync(join(path, 'notes.txt'))).toBe(true);
  });
});

describe('creating a partial workspace', () => {
  async function emptyFolder(): Promise<string> {
    return join(await mkdtemp(join(tmpdir(), 'uvcs-partial-')), 'game');
  }

  const request = (path: string) => ({ name: 'game', path, repository: 'game@local', downloads: ['Code', 'Audio/engine.wav'] });

  it('creates a regular workspace in a pooled shell, then downloads what was picked with one cm partial configure of its own process', async () => {
    const path = await emptyFolder();
    const { service, commands } = workspaces({ 'workspace create': '', 'partial configure': '', 'workspace list': formatOutput(['game', path, 'g1']) });

    expect(await service.createPartial(request(path), 'op-1')).toEqual({ name: 'game', path, guid: 'g1' });
    expect(commands.map(({ via, args }) => ({ via, args: args.slice(0, 2) }))).toEqual([
      { via: 'query', args: ['workspace', 'create'] },
      { via: 'execute', args: ['partial', 'configure'] },
      { via: 'query', args: ['workspace', 'list'] },
    ]);
    expect(commands[0]!.args).toEqual(['workspace', 'create', 'game', path, 'game@local']);
    expect(commands[1]).toMatchObject({ args: ['partial', 'configure', '+/Code', '+/Audio/engine.wav'], options: { cwd: path } });
  });

  it("reports what cm partial configure downloads as the operation's progress", async () => {
    const path = await emptyFolder();
    const { service, progress } = workspaces({
      'workspace create': '',
      'partial configure': 'Updated 2 MB of 8 MB (1 of 4 files to download / 1 of 4 operations to apply) - /Code/Ship.cs\n',
      'workspace list': formatOutput(['game', path, 'g1']),
    });

    await service.createPartial(request(path), 'op-1');

    expect(progress.at(-1)).toMatchObject({ stage: 'downloading', current: 1, total: 4, currentItem: '/Code/Ship.cs' });
  });

  it('removes the workspace, and the folder it made, when the download fails, so creating it again works', async () => {
    const path = await emptyFolder();
    const { service, lines } = workspaces({
      'workspace create': async () => {
        await mkdir(path);
        return '';
      },
      'partial configure': cmFails('The path /Code was not found.'),
      'workspace delete': '',
    });

    await expect(service.createPartial(request(path), 'op-1')).rejects.toThrow('The path /Code was not found.');
    expect(lines().at(-1)).toBe(`workspace delete ${path}`);
    expect(existsSync(path)).toBe(false);
  });

  it('removes the workspace when the download is stopped', async () => {
    const path = await emptyFolder();
    const stopDownload: { run?: () => void } = {};
    const stopped = runsUntilCancelled('Error: Operation cancelled.') as Extract<CmAnswer, (...args: never[]) => unknown>;
    const { service, operations, lines } = workspaces({
      'workspace create': '',
      'partial configure': (call) => {
        stopDownload.run?.();
        return stopped(call);
      },
      'workspace delete': '',
    });
    stopDownload.run = () => operations.cancel('op-2');

    const creating = service.createPartial(request(path), 'op-2');

    await expect(creating).rejects.toThrow('Operation cancelled.');
    expect(lines().at(-1)).toBe(`workspace delete ${path}`);
  });

  it('removes the workspace without downloading when stopped while it was being created', async () => {
    const path = await emptyFolder();
    let created!: () => void;
    let creatingStarted!: () => void;
    const started = new Promise<void>((resolve) => (creatingStarted = resolve));
    const { service, operations, lines } = workspaces({
      'workspace create': () => {
        creatingStarted();
        return new Promise<string>((resolve) => (created = () => resolve('')));
      },
      'partial configure': '',
      'workspace delete': '',
    });

    const creating = service.createPartial(request(path), 'op-3');
    await started;
    operations.cancel('op-3');
    created();

    await expect(creating).rejects.toThrow('Creating the workspace was stopped.');
    expect(lines()).toEqual([`workspace create game ${path} game@local`, `workspace delete ${path}`]);
  });

  it('refuses to create a partial workspace with nothing to download, before asking cm anything', async () => {
    const path = await emptyFolder();
    const { service, lines } = workspaces({});

    await expect(service.createPartial({ ...request(path), downloads: [] }, 'op-4')).rejects.toThrow('Pick at least one folder or file to download.');
    expect(lines()).toEqual([]);
  });

  it('leaves nothing to remove when the workspace itself could not be created', async () => {
    const path = await emptyFolder();
    const { service, lines } = workspaces({ 'workspace create': cmFails('Error: The workspace name is already in use.') });

    await expect(service.createPartial(request(path), 'op-1')).rejects.toThrow('The workspace name is already in use.');
    expect(lines()).toEqual([`workspace create game ${path} game@local`]);
  });
});

describe('update', () => {
  it('updates with one cm update of its own process that never opens a merge tool', async () => {
    const { service, commands } = workspaces({ ...WORKSPACE_NAMES, update: '' });

    await service.update(WORKSPACE, 'op-1');

    expect(commands).toMatchObject([{ via: 'query', args: ['getworkspacefrompath', WORKSPACE, expect.any(String)] }, { via: 'execute', args: updateCommand('standard').args, options: { cwd: WORKSPACE } }]);
    expect(commands[1]?.args).toContain('--dontmerge');
  });

  it('updates a partial workspace with cm partial update, which never merges either', async () => {
    const { service, commands } = workspaces({ getworkspacefrompath: formatOutput(['game', 'a0411612', 'partial', 'static']), partial: '' });

    await service.update(WORKSPACE, 'op-1');

    expect(commands.at(-1)).toMatchObject({ via: 'execute', args: ['partial', 'update', '--dontmerge'], options: { cwd: WORKSPACE } });
  });

  it('updates only the items asked for in a partial workspace, with one cm partial update for them', async () => {
    const { service, commands } = workspaces({ getworkspacefrompath: formatOutput(['game', 'a0411612', 'partial', 'static']), partial: '' });

    await service.update(WORKSPACE, 'op-1', ['Code/Ship.cs', 'Code']);

    expect(commands.slice(1)).toMatchObject([{ via: 'execute', args: ['partial', 'update', 'Code/Ship.cs', 'Code', '--dontmerge'], options: { cwd: WORKSPACE } }]);
  });

  // `cm update` takes one path per command, and `cm partial update` would make the workspace partial.
  it('updates only the files asked for in a standard workspace, with one cm update for each', async () => {
    const { service, commands } = workspaces({ ...WORKSPACE_NAMES, update: '' });

    await service.update(WORKSPACE, 'op-1', ['Art/Ship.png', 'Docs/README.md']);

    expect(commands.slice(1)).toMatchObject([
      { via: 'execute', args: fileUpdateCommand('Art/Ship.png').args, options: { cwd: WORKSPACE } },
      { via: 'execute', args: fileUpdateCommand('Docs/README.md').args, options: { cwd: WORKSPACE } },
    ]);
  });

  it('updates the items asked for in as many cm partial updates as their paths need', async () => {
    const { service, commands } = workspaces({ getworkspacefrompath: formatOutput(['game', 'a0411612', 'partial', 'static']), partial: '' });
    const paths = Array.from({ length: 2_000 }, (_, index) => `Assets/Folder number ${index}/Texture.png`);

    await service.update(WORKSPACE, 'op-1', paths);

    const updates = commands.slice(1);
    expect(updates.length).toBeGreaterThan(1);
    expect(updates.every((command) => command.via === 'execute' && command.args.at(-1) === '--dontmerge')).toBe(true);
    expect(updates.flatMap((command) => command.args.slice(2, -1))).toEqual(paths);
  });

  it('explains an update stopped by local changes that collide with incoming ones', async () => {
    const { service } = workspaces({
      ...WORKSPACE_NAMES,
      update: cmFails(
        '<STAGE:Calculating conflicts>\nThe update operation detected conflicts. The operation cannot continue since it was run with the --dontmerge option.\n<STAGE:Finished>\n',
      ),
    });

    const error = await service.update(WORKSPACE, 'op-1').catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      message: 'Some of your local changes collide with incoming ones. Open Incoming to merge them while updating.',
      command: { commandLine: 'cm update --forcedetailedprogress --noinput --dontmerge' },
    });
  });

  it('names the files it couldn’t write, as an update that did the rest', async () => {
    const held = join(WORKSPACE, 'Art', 'Ship.png');
    const inUse = `The process cannot access the file '${held}' because it is being used by another process.`;
    const { service } = workspaces({ ...WORKSPACE_NAMES, update: cmFails(`Unity VCS is updating your workspace. Wait a moment, please...\nError updating '${held}': ${inUse}\n`) });

    expect(await service.update(WORKSPACE, 'op-1')).toEqual({
      notUpdated: [{ path: 'Art/Ship.png', reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' }],
    });
  });

  it('keeps any other failure as cm reported it', async () => {
    const { service } = workspaces({ ...WORKSPACE_NAMES, update: cmFails('Error: The server is unreachable.') });

    await expect(service.update(WORKSPACE, 'op-1')).rejects.toThrow('The server is unreachable.');
  });

  it('can be cancelled', async () => {
    const { service, operations } = workspaces({ ...WORKSPACE_NAMES, update: runsUntilCancelled('Error: Operation cancelled.') });

    const updating = service.update(WORKSPACE, 'op-9');
    operations.cancel('op-9');

    await expect(updating).rejects.toThrow('Operation cancelled.');
  });
});

describe('a new workspace for a task', () => {
  it('switches the empty workspace with one plain cm switch of its own process', async () => {
    const { service, commands } = workspaces({ ...WORKSPACE_NAMES, switch: '' });

    await service.switchNewWorkspace(WORKSPACE, 'br:/main/task2', 'op-1');

    expect(commands.at(-1)).toMatchObject({ via: 'execute', args: ['switch', 'br:/main/task2', '--forcedetailedprogress', '--noinput'], options: { cwd: WORKSPACE } });
  });
});

describe('a partial workspace', () => {
  it('loads and unloads what changed with one cm partial configure of its own process, run in the workspace', async () => {
    const { service, commands } = workspaces({ 'partial configure': '', ...PARTIAL_WORKSPACE_NAMES });

    await service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }, { path: 'Docs', load: false }], 'op-1');

    expect(commands.filter((command) => command.via === 'execute')).toMatchObject([{ via: 'execute', args: ['partial', 'configure', '+/Assets', '-/Docs'], options: { cwd: WORKSPACE } }]);
  });

  it('reports what cm partial configure downloads as the operation\'s progress', async () => {
    const { service, progress } = workspaces({
      'partial configure': 'Unity VCS is updating your workspace. Wait a moment, please...\nUpdated 2 MB of 8 MB (1 of 4 files to download / 1 of 4 operations to apply) - /Assets/rock.png\n',
      ...PARTIAL_WORKSPACE_NAMES,
    });

    await service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }], 'op-1');

    expect(progress.at(-1)).toMatchObject({ stage: 'downloading', current: 1, total: 4, currentItem: '/Assets/rock.png' });
  });

  it('keeps its kind: no window is told it changed', async () => {
    const { service, kindChanges } = workspaces({ 'partial configure': '', ...PARTIAL_WORKSPACE_NAMES });

    await service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }], 'op-1');

    expect(kindChanges).toEqual([]);
  });
});

describe('a standard workspace choosing what to download', () => {
  it('becomes partial with the same cm partial configure, and every window is told its kind changed', async () => {
    const { service, commands, kindChanges } = workspaces({ 'partial configure': '', ...WORKSPACE_NAMES });

    await service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }, { path: 'Docs', load: false }], 'op-1');

    expect(commands.map((command) => command.args.slice(0, 2))).toEqual([['getworkspacefrompath', WORKSPACE], ['partial', 'configure']]);
    expect(kindChanges).toEqual([WORKSPACE]);
  });

  it('tells its kind may have changed even when cm partial configure fails, since it may have converted it before failing', async () => {
    const { service, kindChanges } = workspaces({ 'partial configure': cmFails('Some items could not be downloaded.'), ...WORKSPACE_NAMES });

    await expect(service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }], 'op-1')).rejects.toThrow('Some items could not be downloaded.');

    expect(kindChanges).toEqual([WORKSPACE]);
  });

  it('still chooses what to download when its kind cannot be read, and tells its kind may have changed', async () => {
    const { service, commands, kindChanges } = workspaces({ 'partial configure': '', getworkspacefrompath: cmFails('The workspace could not be read.') });

    await service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }], 'op-1');

    expect(commands.filter((command) => command.via === 'execute')).toMatchObject([{ args: ['partial', 'configure', '+/Assets'] }]);
    expect(kindChanges).toEqual([WORKSPACE]);
  });

  it('reads its kind again afterwards, since the one read before is now wrong', async () => {
    const { service, lines } = workspaces({ 'partial configure': '', ...WORKSPACE_NAMES });

    const kindReads = () => lines().filter((line) => line.startsWith('getworkspacefrompath')).length;
    await service.configurePartial(WORKSPACE, [{ path: 'Assets', load: true }], 'op-1');
    await service.configurePartial(WORKSPACE, [{ path: 'Docs', load: true }], 'op-2');

    expect(kindReads()).toBe(2);
  });

  it("tells what a folder has loaded with one local cm ls of the folder, read as it arrives, its private files left out", async () => {
    // `cm ls <folder>` lists the folder itself first, then the children the workspace has loaded, with the OS's separator.
    const { service, commands } = workspaces({
      ls: formatOutput(['Assets', 'dir', 4, ''], ['Assets\\Textures', 'dir', 4, ''], ['Assets\\hero ñ.png', 'bin', 9, ''], ['Assets\\notes.txt', 'txt', '', '']),
    });

    expect(await service.loadedIn(WORKSPACE, 'Assets')).toEqual(['Assets/Textures', 'Assets/hero ñ.png']);
    expect(commands).toMatchObject([{ via: 'query', readsRecords: true, args: loadedItemsArgs([join(WORKSPACE, 'Assets')]), options: { cwd: WORKSPACE } }]);
  });

  it("tells what the root has loaded: nothing in a partial workspace just created", async () => {
    const { service, commands } = workspaces({ ls: formatOutput(['', 'dir', 0, '']) });

    expect(await service.loadedIn(WORKSPACE, '')).toEqual([]);
    expect(commands).toMatchObject([{ args: loadedItemsArgs([WORKSPACE]) }]);
  });
});

describe('a partial workspace downloading its whole branch', () => {
  const PARTIAL_ON_TASK1 = { 'status --header --xml': STATUS_HEADER, status: pendingStatus(WORKSPACE), ...PARTIAL_WORKSPACE_NAMES };

  it('switches to its own branch with a standard cm switch of its own process, then every window is told its kind changed', async () => {
    const { service, commands, kindChanges } = workspaces({ ...PARTIAL_ON_TASK1, switch: '' });

    expect(await service.downloadWholeBranch(WORKSPACE, 'op-1')).toMatchObject({ kind: 'switched' });

    expect(commands.filter((command) => command.via === 'execute')).toMatchObject([{ args: ['switch', 'br:/main/task1', '--forcedetailedprogress', '--noinput'], options: { cwd: WORKSPACE } }]);
    expect(kindChanges).toEqual([WORKSPACE]);
  });

  it('reads its kind again afterwards, since the one read before is now wrong', async () => {
    const { service, lines } = workspaces({ ...PARTIAL_ON_TASK1, switch: '' });

    const kindReads = () => lines().filter((line) => line.startsWith('getworkspacefrompath')).length;
    await service.downloadWholeBranch(WORKSPACE, 'op-1');
    const readsBefore = kindReads();
    await service.info(WORKSPACE);

    expect(kindReads()).toBe(readsBefore + 1);
  });

  it('tells its kind may have changed when the switch fails, since cm may have converted it before failing', async () => {
    const { service, kindChanges } = workspaces({ ...PARTIAL_ON_TASK1, switch: cmFails('The server is not reachable.') });

    await expect(service.downloadWholeBranch(WORKSPACE, 'op-1')).rejects.toThrow('The server is not reachable.');

    expect(kindChanges).toEqual([WORKSPACE]);
  });

  it('tells its kind may have changed when its kind cannot be read and the switch fails', async () => {
    const { service, kindChanges } = workspaces({ ...PARTIAL_ON_TASK1, getworkspacefrompath: cmFails('The workspace could not be read.') });

    await expect(service.downloadWholeBranch(WORKSPACE, 'op-1')).rejects.toThrow();

    expect(kindChanges).toEqual([WORKSPACE]);
  });

  it('refuses a standard workspace, switching nothing and telling no window', async () => {
    const { service, commands, kindChanges } = workspaces({ ...PARTIAL_ON_TASK1, ...WORKSPACE_NAMES });

    await expect(service.downloadWholeBranch(WORKSPACE, 'op-1')).rejects.toThrow('This workspace already has the whole branch.');

    expect(commands.some((command) => command.via === 'execute')).toBe(false);
    expect(kindChanges).toEqual([]);
  });
});

describe('watching a workspace', () => {
  it("shows the workspace's cm sessions and watches it for the calling window", async () => {
    const watch = vi.fn(() => ({ complete: true }) as never);
    const { service, shown } = workspaces({}, { watch, coverageOf: () => undefined }, { showsHomeScreen: () => true });
    const window = { id: 7, isDestroyed: () => false } as unknown as WebContents;

    await runForCaller(window, () => service.watch(WORKSPACE));

    expect(shown).toEqual([WORKSPACE]);
    expect(watch).toHaveBeenCalledWith(7, WORKSPACE);
  });

  it('tells the windows which workspace the calling window shows now, or none, so the page windows it left behind close', async () => {
    const workspaceShown = vi.fn();
    const window = { id: 7, isDestroyed: () => false } as unknown as WebContents;
    const { service } = workspaces({}, { watch: async () => 'full' as const, coverageOf: () => undefined, release: () => undefined }, { showsHomeScreen: () => true, workspaceShown });

    await runForCaller(window, () => service.watch(WORKSPACE));
    await runForCaller(window, () => service.unwatch());

    expect(workspaceShown.mock.calls).toEqual([
      [7, WORKSPACE],
      [7, undefined],
    ]);
  });

  it("lets the home folder's cm sessions go once no window shows the home screen, and keeps them while one does", async () => {
    const window = { id: 7, isDestroyed: () => false } as unknown as WebContents;
    let homeScreen = true;
    const { service, released } = workspaces({}, { watch: async () => 'full' as const, coverageOf: () => undefined }, { showsHomeScreen: () => homeScreen });

    await runForCaller(window, () => service.watch(WORKSPACE));
    expect(released).toEqual([]);

    homeScreen = false;
    await runForCaller(window, () => service.watch(WORKSPACE));
    expect(released).toEqual([homedir()]);
  });

  it.each([
    ['opens it first: never let go', [homedir(), WORKSPACE], []],
    ['opens it after another window opened another workspace: let go before it opened only', [WORKSPACE, homedir()], [homedir()]],
  ])('keeps the cm sessions of a workspace in the home folder itself while a window shows it, whichever %s', async (_order, opened, releasedHome) => {
    const window = { id: 7, isDestroyed: () => false } as unknown as WebContents;
    const watched = new Set<string>();
    const watchers = {
      watch: async (_viewer: number, workspacePath: string) => (watched.add(workspacePath), 'full' as const),
      coverageOf: (workspacePath: string) => (watched.has(workspacePath) ? ('full' as const) : undefined),
    };
    const { service, released, shown } = workspaces({}, watchers, { showsHomeScreen: () => false });

    for (const workspacePath of opened) await runForCaller(window, () => service.watch(workspacePath));

    expect(shown).toEqual(opened);
    expect(released).toEqual(releasedHome);
  });
});

describe('other workspaces', () => {
  it('finds the root of the workspace holding a folder, or none outside any workspace, with a local read in any directory', async () => {
    const { service, commands } = workspaces({
      getworkspacefrompath: ({ args }) => (args[1] === join(WORKSPACE, 'src') ? `${WORKSPACE}\n` : cmFails(`Error: ${args[1]} is not in a workspace.`)),
    });

    expect(await service.findRoot(join(WORKSPACE, 'src'))).toBe(WORKSPACE);
    expect(await service.findRoot(tmpdir())).toBeNull();
    expect(commands.map(({ via, options }) => ({ via, options }))).toEqual([
      { via: 'query', options: { anyDirectory: true } },
      { via: 'query', options: { anyDirectory: true } },
    ]);
  });

  it("glances at another workspace's branch and pending changes with two local cm status, in any directory", async () => {
    const { service, commands } = workspaces({ 'status --header --xml': STATUS_HEADER, status: pendingStatus(WORKSPACE, change('CH', 'a.cs')) });

    expect(await service.glance(WORKSPACE)).toEqual({ selector: { kind: 'branch', name: '/main/task1' }, pendingCount: 1 });
    expect(commands.map(({ via, args, options }) => ({ via, args, options }))).toEqual([
      { via: 'query', args: ['status', '--header', '--xml', WORKSPACE], options: { anyDirectory: true } },
      { via: 'query', args: statusRecordsArgs(WORKSPACE), options: { anyDirectory: true } },
    ]);
  });

  it("glances at a Unity organization's workspace with those two commands, as the switcher shows no repository from it", async () => {
    const { service, commands } = workspaces({
      'status --header --xml': statusHeader('/main/task1', { repository: 'game', server: UNITY_ORGANIZATION.byId }),
      status: pendingStatus(WORKSPACE),
    });

    expect(await service.glance(WORKSPACE)).toEqual({ selector: { kind: 'branch', name: '/main/task1' }, pendingCount: 0 });
    expect(commands).toHaveLength(2);
  });

  it('tells what every listed workspace works on with one local cm wi each, in a pooled shell in any directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'uvcs-heads-'));
    const [game, cloud] = [join(root, 'game'), join(root, 'cloud game')];
    await Promise.all([mkdir(game), mkdir(cloud)]);
    const { service, commands } = workspaces({
      wi: ({ args }) => (args[1] === game ? 'BR\u001f/main/task1\u001fgame@local\n' : `CS\u001f153\u001f3dtest/game@${UNITY_ORGANIZATION.byName}\n`),
    });

    expect(await service.heads([game, cloud, join(root, 'gone')])).toEqual({
      [game]: { repository: 'game@local', repositoryName: 'game', selector: { kind: 'branch', name: '/main/task1' } },
      [cloud]: { repository: `3dtest/game@${UNITY_ORGANIZATION.byName}`, repositoryName: '3dtest/game', selector: { kind: 'changeset', name: '153' } },
    });
    expect(commands.map(({ via, args, options }) => ({ via, path: args[1], options }))).toEqual([
      { via: 'query', path: game, options: { anyDirectory: true } },
      { via: 'query', path: cloud, options: { anyDirectory: true } },
    ]);
  });

  it('tells how every listed workspace holds its files with one local cm getworkspacefrompath each, one at a time with the heads', async () => {
    const root = await mkdtemp(join(tmpdir(), 'uvcs-kinds-'));
    const [art, remote] = [join(root, 'art'), join(root, 'remote')];
    await Promise.all([mkdir(art), mkdir(remote)]);
    let reading = 0;
    let most = 0;
    const oneAtATime = (answer: CmAnswer): CmAnswer => async (command) => {
      most = Math.max(most, ++reading);
      await Promise.resolve();
      reading--;
      return typeof answer === 'function' ? answer(command) : answer;
    };
    const { service, commands } = workspaces({
      getworkspacefrompath: oneAtATime(({ args }) => formatOutput(args[1] === art ? ['partial', 'static'] : ['regular', 'dynamic'])),
      wi: oneAtATime('BR\u001f/main\u001fgame@local\n'),
    });

    const [kinds] = await Promise.all([service.kinds([art, remote, join(root, 'gone')]), service.heads([art, remote])]);

    expect(kinds).toEqual({ [art]: 'partial', [remote]: 'dynamic' });
    expect(most).toBe(1);
    expect(commands.filter(({ args }) => args[0] === 'getworkspacefrompath').map(({ via, args, options }) => ({ via, path: args[1], options }))).toEqual([
      { via: 'query', path: art, options: { anyDirectory: true } },
      { via: 'query', path: remote, options: { anyDirectory: true } },
    ]);
  });
});
