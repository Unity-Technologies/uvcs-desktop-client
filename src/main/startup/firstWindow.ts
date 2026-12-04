import type { AppSettings } from '@shared/domain/settings';
import type { CmClient } from '../cm/CmClient';
import type { EarlyCalls } from '../ipc/EarlyCalls';
import type { WorkspaceWindows } from '../window/WorkspaceWindows';
import type { CommandLogRelay } from './commandLogRelay';
import { readFirstScreen } from './firstScreenReads';

interface FirstScreenSources {
  cm: Pick<CmClient, 'warmUp' | 'showWhileOpening'>;
  windows: Pick<WorkspaceWindows, 'firstWorkspace'>;
  early: Pick<EarlyCalls, 'start'>;
  settings: { get(): AppSettings };
}

interface FirstWindow extends FirstScreenSources {
  windows: Pick<WorkspaceWindows, 'firstWorkspace' | 'openFirst'>;
  early: Pick<EarlyCalls, 'start' | 'expireUntaken'>;
  commandLog: Pick<CommandLogRelay, 'windowsOpened'>;
  /**
   * Whether `cm` can run (`CmRuntime.isReady`): not while the app's own is set up, which the window shows first; its
   * screen is read once that's done, by the page.
   */
  cmReady: () => boolean;
}

/**
 * The first screen read ahead (`readFirstScreenAhead`): the workspace's, undefined for the home screen's; null when
 * none was, as the launch names a folder. `failed`: starting its reads failed, so the window reads its screen as it
 * opens; `workspacePath` is then the one it tried to read, as far as it got.
 */
export type FirstScreenRead = { workspacePath: string | undefined; failed?: boolean } | null;

/**
 * Starts what the first window shows on its way as the main module loads, before Electron is ready (50-60 ms later)
 * and before its window is created (50-100 ms more), as `cm` needs neither: `cm version`, and the first screen of the
 * workspace it reopens (or the home screen): its `cm shell`s, which answer their first command after about a second
 * (the workspace's shown while it opens, `showWhileOpening`, so launch's profiles read runs there and none start in
 * the home folder), and its reads (`readFirstScreen`).
 *
 * A launch that names a folder (`namesAFolder`: Windows and Linux pass it as an argument) opens the workspace `cm`
 * finds holding it, so only `cm version` is read ahead, and the screen when the window opens. macOS names it later
 * (`open-file`), so there the last workspace's screen is read ahead anyway, and its answers expire unused
 * (`EARLY_ANSWER_MS`) while the window opens on the named one (`openFirstWindow`).
 */
export function readFirstScreenAhead({ cm, windows, early, settings }: FirstScreenSources, namesAFolder: boolean): FirstScreenRead {
  let workspacePath: string | undefined;
  try {
    // Known before any read starts, so a read that fails still says what it was for (the start-up record).
    workspacePath = namesAFolder ? undefined : windows.firstWorkspace();
    early.start('system.cmVersion', []);
    if (namesAFolder) return null;
    readScreenOf(workspacePath, { cm, early, settings });
    return { workspacePath };
  } catch (error) {
    // Reading ahead only saves time: the window still opens, and reads its screen then. One that failed partway may
    // start some of those reads again, on this failure path only.
    console.warn('[start-up] Reading the first screen ahead failed:', error);
    return { workspacePath, failed: true };
  }
}

/**
 * Opens the first window at launch (`openFirst`), its first screen read ahead (`readFirstScreenAhead`) unless that was
 * another or none, which is read now (once `cm` can run). The answers its page doesn't take then expire, and the commands logged before
 * it opened reach its command log.
 */
export function openFirstWindow({ cm, windows, early, settings, commandLog, cmReady }: FirstWindow, readAhead: FirstScreenRead): void {
  const workspacePath = windows.firstWorkspace();
  const readNow = readAhead === null || readAhead.failed === true || readAhead.workspacePath !== workspacePath;
  if (readNow && cmReady()) readScreenOf(workspacePath, { cm, early, settings });
  void windows.openFirst();
  early.expireUntaken();
  commandLog.windowsOpened();
}

function readScreenOf(workspacePath: string | undefined, { cm, early, settings }: Omit<FirstScreenSources, 'windows'>): void {
  if (workspacePath) cm.showWhileOpening(workspacePath);
  else cm.warmUp();
  readFirstScreen(early, settings.get(), workspacePath);
}
