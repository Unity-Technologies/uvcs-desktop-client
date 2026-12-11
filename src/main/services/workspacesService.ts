import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';
import type { CreatePartialWorkspaceRequest, CreateWorkspaceRequest, WatchCoverage, WorkspacesApi } from '@shared/api/workspaces';
import type { FileNotUpdated, UpdateOutcome } from '@shared/domain/filesNotUpdated';
import type { SwitchResult, WholeBranchChangesAction } from '@shared/domain/switchWithChanges';
import type { PartialRule, WorkspaceInfo, WorkspaceKind, WorkspaceSummary } from '@shared/domain/workspace';
import { recordFormat } from '../cm/formatRecords';
import { loadedItemsArgs, readLoadedItem } from '../cm/loadedItems';
import { partialConfigureCommand } from '../cm/partialWorkspace';
import { fileUpdateCommand, partialUpdateCommands, switchCommand, updateCommand, type ProgressingCommand } from '../cm/updateArgs';
import { readWorkingObjectComment } from '../cm/workingObjectComment';
import { readWorkspaceGlance } from '../cm/workspaceGlance';
import { workspaceCreateArgs } from '../cm/workspaceCreateArgs';
import { workspaceHeadsReader } from '../cm/workspaceHeads';
import { workspaceKindsReader } from '../cm/workspaceKinds';
import { workspaceReadTurns } from '../cm/workspaceReadTurns';
import { workspaceRepositoryLookup } from '../cm/workspaceRepositories';
import { findWorkspaceRoot } from '../cm/workspaceRoot';
import { locateInWorkspace } from '../links/locateInWorkspace';
import { CmError } from '../cm/CmError';
import { checkNewWorkspaceFolder } from '../files/newWorkspaceFolder';
import { callerId } from '../ipc/caller';
import type { OperationContext } from '../operations/OperationTracker';
import { kindDependencies } from '../workspace/shelveFlowDependencies';
import { readTrayRuns } from '../system/uvcsTray';
import { runUpdating } from '../workspace/runUpdating';
import { readSwitchPreflight } from '../workspace/switchPreflight';
import { downloadWholeBranch, switchWithChanges } from '../workspace/switchWithChanges';
import type { ServiceContext, SwitchContext } from './ServiceContext';

const UPDATE_NEEDS_MERGE = 'Some of your local changes collide with incoming ones. Open Incoming to merge them while updating.';

/**
 * `tellKindChanged` tells every window a workspace's kind changed, so the lists showing it read it again (the kind
 * they read once is kept for good: `workspaceKindQuery`).
 */
export function createWorkspacesService(
  { cm, operations, watchers, windows, settings, headers }: ServiceContext,
  { switchShelves, leftChanges }: SwitchContext,
  tellKindChanged: (workspacePath: string) => void,
): WorkspacesApi {
  const { kindOf, forgetKind } = kindDependencies(headers);
  const switchDependencies = { cm, settings, records: switchShelves, leftChanges, backupsRoot: join(app.getPath('userData'), 'switch-backups'), kindOf, forgetKind };
  const lookUpRepository = workspaceRepositoryLookup(cm);
  // The heads and the kinds of the listed workspaces read one workspace at a time between them, so one pooled shell stays free.
  const listedReadTurns = workspaceReadTurns();
  const readHeads = workspaceHeadsReader(cm, listedReadTurns);
  const readKinds = workspaceKindsReader(cm, listedReadTurns);
  /** Folders `create` made (they didn't exist or were empty): the only ones `discardNew` may delete. */
  const createdFolders = new Set<string>();

  async function list(): Promise<WorkspaceSummary[]> {
    const args = ['workspace', 'list', `--format=${recordFormat(['wkname', 'path', 'wkid'])}`];
    const workspaces = await cm.queryRecords(args, ([name = '', path = '', guid = '']) => ({ name, path, guid }), { anyDirectory: true });
    // The client registry can list the same workspace several times; show each folder once.
    return [...new Map(workspaces.map((workspace) => [workspace.path, workspace])).values()];
  }

  async function info(workspacePath: string): Promise<WorkspaceInfo> {
    const [status, { name, kind }] = await Promise.all([headers.status(workspacePath), headers.names(workspacePath)]);

    // `kind` already says whether it's partial; the window gets it from there, not from the status's `partial`.
    const { repositoryName, server, selector, loadedChangeset } = status;
    return { name, path: workspacePath, repository: `${repositoryName}@${server}`, repositoryName, server, selector, loadedChangeset, kind };
  }

  async function create(request: CreateWorkspaceRequest): Promise<WorkspaceSummary> {
    const args = workspaceCreateArgs(request);
    // A dynamic workspace's create waits for its file system to mount it (up to 30 s): a process, not a pooled shell.
    await createRegistered(request.path, () => (request.kind === 'dynamic' ? cm.execute(args) : cm.query(args)));
    return listedAs(request.name);
  }

  /**
   * A regular workspace, made partial by its first `cm partial configure`, which downloads what was picked: no update
   * runs before it, since an update of nothing would be a command more. The configure runs in a process of its own in
   * the workspace, as every partial command does. If it fails or is stopped, the workspace would be a standard one with
   * nothing downloaded, whose name and folder block creating it again: it goes.
   */
  function createPartial(request: CreatePartialWorkspaceRequest, operationId: string): Promise<WorkspaceSummary> {
    return operations.run(operationId, async (context) => {
      // A partial workspace of nothing would be a regular one with nothing downloaded: never created.
      if (request.downloads.length === 0) throw new Error('Pick at least one folder or file to download.');
      await createRegistered(request.path, () => cm.query(workspaceCreateArgs(request)));
      try {
        // Stopped while the workspace was being created: nothing is downloaded.
        if (context.signal.aborted) throw new Error('Creating the workspace was stopped.');
        const rules = request.downloads.map((path) => ({ path, load: true }));
        await configureLoads(request.path, rules, context);
      } catch (error) {
        await discardNew(request.path).catch(() => undefined);
        throw error;
      }
      return listedAs(request.name);
    });
  }

  /** Runs `cm workspace create`, remembering the folder when it made it, so `discardNew` may delete it. */
  async function createRegistered(path: string, createIt: () => Promise<unknown>): Promise<void> {
    const madeHere = (await checkNewWorkspaceFolder(path)) === 'available';
    await createIt();
    if (madeHere) createdFolders.add(path);
  }

  async function listedAs(name: string): Promise<WorkspaceSummary> {
    const created = (await list()).find((workspace) => workspace.name === name);
    if (!created) throw new Error(`Workspace ${name} was not found after creating it.`);
    return created;
  }

  async function rename(workspacePath: string, newName: string): Promise<void> {
    const { name } = await headers.names(workspacePath);
    await cm.query(['workspace', 'rename', name, newName]);
    headers.forget(workspacePath);
  }

  async function remove(workspacePath: string): Promise<void> {
    await cm.query(['workspace', 'delete', workspacePath]);
  }

  /**
   * `paths` update one batch after the other (a partial workspace's) or one file after the other (a standard one's): a
   * stop leaves the later ones as they were, and one that fails fails the update, the files earlier ones couldn't write
   * included.
   */
  function update(workspacePath: string, operationId: string, paths?: readonly string[]): Promise<UpdateOutcome> {
    return operations.run(operationId, async (context) => {
      try {
        const commands = updateCommandsFor(await kindOf(workspacePath), paths);
        const notUpdated: FileNotUpdated[] = [];
        for (const command of commands) notUpdated.push(...(await runUpdating(cm, workspacePath, command, context)));
        return { notUpdated };
      } catch (error) {
        if (error instanceof CmError && error.message.includes('--dontmerge')) throw error.withMessage(UPDATE_NEEDS_MERGE);
        throw error;
      }
    });
  }

  /**
   * A window shows the workspace: its `cm shell`s start, and the home folder's go once no window shows the home screen,
   * instead of idling for minutes; they served the home screen this window may have come from. Unless a window, this
   * one or another, shows a workspace in the home folder itself: those shells are its own. The page windows it opened
   * on another workspace close.
   */
  async function watch(workspacePath: string): Promise<WatchCoverage> {
    cm.show(workspacePath);
    windows.workspaceShown(callerId(), workspacePath);
    const coverage = watchers.watch(callerId(), workspacePath);
    const home = homedir();
    if (!windows.showsHomeScreen() && watchers.coverageOf(home) === undefined) cm.release(home);
    return coverage;
  }

  function switchNewWorkspace(workspacePath: string, targetSpec: string, operationId: string): Promise<UpdateOutcome> {
    return operations.run(operationId, async (context) => ({
      notUpdated: await runUpdating(cm, workspacePath, switchCommand(targetSpec, await kindOf(workspacePath)), context),
    }));
  }

  /**
   * Runs a step that turns a workspace of kind `from` into another kind. A failure may come after it converted it, so
   * the kind read before is forgotten and the windows are told it changed either way.
   */
  async function changingKind<T>(workspacePath: string, from: WorkspaceKind, step: () => Promise<T>): Promise<T> {
    // The kind only decides whether to tell the windows (a local, cached read): a read that fails must not stop the
    // user's choice, and telling once too often only makes a window read the kind again.
    const converts = await kindOf(workspacePath).then(
      (kind) => kind === from,
      () => true,
    );
    try {
      return await step();
    } finally {
      if (converts) {
        headers.forget(workspacePath);
        tellKindChanged(workspacePath);
      }
    }
  }

  /** The first `cm partial configure` on a standard workspace makes it partial. */
  function configurePartial(workspacePath: string, rules: PartialRule[], operationId: string): Promise<void> {
    return operations.run(operationId, (context) => changingKind(workspacePath, 'standard', () => configureLoads(workspacePath, rules, context)));
  }

  /** Runs `cm partial configure` in the workspace, reporting what it downloads as the operation's progress. */
  async function configureLoads(workspacePath: string, rules: PartialRule[], { signal, progressOf }: OperationContext): Promise<void> {
    const { args, readProgress } = partialConfigureCommand(rules);
    await cm.execute(args, { cwd: workspacePath, signal, onOutputLine: progressOf(readProgress) });
  }

  /** A standard switch to its own branch makes a partial workspace standard. */
  function downloadWholeBranchOf(workspacePath: string, operationId: string, pendingChanges?: WholeBranchChangesAction): Promise<SwitchResult> {
    return operations.run(operationId, (context) =>
      changingKind(workspacePath, 'partial', () => downloadWholeBranch(switchDependencies, workspacePath, pendingChanges, context)),
    );
  }

  async function loadedIn(workspacePath: string, folder: string): Promise<string[]> {
    const items = await cm.queryRecords(loadedItemsArgs([join(workspacePath, folder)]), readLoadedItem, { cwd: workspacePath });
    // `cm ls` lists the folder itself first.
    return items.filter((item) => item.path !== folder).map((item) => item.path);
  }

  async function discardNew(workspacePath: string): Promise<void> {
    await cm.query(['workspace', 'delete', workspacePath]);
    if (!createdFolders.delete(workspacePath)) return;
    // Windows keeps files the watcher or a scan still holds for a moment.
    await rm(workspacePath, { recursive: true, force: true, maxRetries: 5 });
  }

  function repositoryOf(workspacePath: string, lookupId: string): Promise<string | null> {
    return operations.read(lookupId, ({ signal }) => lookUpRepository(workspacePath, signal));
  }

  return {
    list,
    info,
    workingObjectComment: (workspacePath, selector) => readWorkingObjectComment(cm, workspacePath, selector),
    repositoryOf,
    heads: readHeads,
    kinds: readKinds,
    findMissing: async (paths) => paths.filter((path) => !existsSync(path)),
    findRoot: (directory) => findWorkspaceRoot(cm, directory),
    locate: (path) => locateInWorkspace(path, { findRoot: (target) => findWorkspaceRoot(cm, target) }),
    canCreateDynamic: () => readTrayRuns(process.platform),
    create,
    createPartial,
    rename,
    remove,
    update,
    watch,
    unwatch: async () => {
      windows.workspaceShown(callerId(), undefined);
      watchers.release(callerId());
    },
    glance: (workspacePath) => readWorkspaceGlance(cm, workspacePath),
    checkNewFolder: checkNewWorkspaceFolder,
    switchNewWorkspace,
    configurePartial,
    loadedIn,
    discardNew,
    switchPreflight: (workspacePath, targetSpec) => readSwitchPreflight(cm, switchShelves, workspacePath, targetSpec),
    switchTo: (workspacePath, targetSpec, operationId, pendingChanges) =>
      operations.run(operationId, (context) => switchWithChanges(switchDependencies, workspacePath, targetSpec, pendingChanges, context)),
    downloadWholeBranch: downloadWholeBranchOf,
  };
}

/** `cm update` takes one path per command, and `cm partial update` would make a standard workspace partial. */
function updateCommandsFor(kind: WorkspaceKind, paths: readonly string[] | undefined): ProgressingCommand[] {
  if (!paths) return [updateCommand(kind)];
  return kind === 'partial' ? partialUpdateCommands(paths) : paths.map(fileUpdateCommand);
}
