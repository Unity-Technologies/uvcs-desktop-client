import { app, webContents, type WebContents } from 'electron';
import { workspacePlace } from '@shared/domain/place';
import type { BranchNamesCache } from '../cm/BranchNamesCache';
import type { CmClient } from '../cm/CmClient';
import { sendEventTo } from '../ipc/sendEvent';
import { parcelBindingPath } from '../watch/native/parcelBindingPath';
import { startWatcherProcess } from '../watch/native/startWatcherProcess';
import { UtilityNativeWatcher } from '../watch/native/UtilityNativeWatcher';
import { treeWatchOf } from '../watch/treeWatchOf';
import { WorkspaceWatcher } from '../watch/WorkspaceWatcher';
import { WorkspaceWatchers, type CreateWatcher, type WatchersListener } from '../watch/WorkspaceWatchers';
import type { WorkspaceHeaders } from '../workspace/WorkspaceHeaders';

/** What a workspace no window shows anymore lets go of. */
interface ShownWorkspaceState {
  cm: Pick<CmClient, 'release'>;
  headers: Pick<WorkspaceHeaders, 'forget'>;
  branchNames: Pick<BranchNamesCache, 'forget'>;
  /** Writes a line to the app's log (`appLog`): the workspace watcher's process, and what stops its watches. */
  log: (text: string) => void;
}

/**
 * Watches the workspaces the windows show: windows on the same workspace share its watcher, its `cm shell` sessions
 * and its branch names, which go once no window shows it. A change, or the watch breaking, goes to the windows showing
 * its workspace only; a `.plastic` rewrite, by the app or any tool, forgets what was read of the workspace.
 */
export function watchShownWorkspaces(
  { cm, headers, branchNames, log }: ShownWorkspaceState,
  createWatcher: CreateWatcher = platformWatcher(log),
): WorkspaceWatchers {
  const listener: WatchersListener = {
    changed: (viewers, workspacePath, change) => {
      if (change.metadata) headers.forget(workspacePath);
      for (const target of windowsOf(viewers)) sendEventTo(target, 'workspaceChanged', { workspacePath, ...change });
    },
    broken: (viewers, workspacePath) => {
      for (const target of windowsOf(viewers)) sendEventTo(target, 'workspaceWatchBroken', { workspacePath });
    },
    stopped: (workspacePath) => {
      cm.release(workspacePath);
      branchNames.forget(workspacePlace(workspacePath));
    },
  };
  return new WorkspaceWatchers(listener, createWatcher);
}

/**
 * Each workspace's watcher, watching its tree as this platform does (`treeWatchOf`). On Windows and macOS the native
 * watch runs in the watcher process, started when a workspace is first watched.
 */
function platformWatcher(log: (text: string) => void): CreateWatcher {
  const bindingPath = (): string =>
    parcelBindingPath({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      platform: process.platform,
      arch: process.arch,
      resolvePackageFile: (request) => require.resolve(request),
    });
  const native = new UtilityNativeWatcher(() => startWatcherProcess(bindingPath(), log), log);
  const createTreeWatch = treeWatchOf(process.platform, native, log);
  return (workspacePath, onChanged, onBroken) => new WorkspaceWatcher(workspacePath, onChanged, onBroken, process.platform, createTreeWatch);
}

function windowsOf(viewers: number[]): WebContents[] {
  return viewers.map((viewer) => webContents.fromId(viewer)).filter((target) => target !== undefined);
}

/** Whether some window shows the workspace: what a window lets go as it leaves it isn't kept again after. */
export function isShown(watchers: Pick<WorkspaceWatchers, 'coverageOf'>, workspacePath: string): boolean {
  return watchers.coverageOf(workspacePath) !== undefined;
}
