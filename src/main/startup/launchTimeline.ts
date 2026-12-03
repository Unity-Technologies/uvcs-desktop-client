// Imported by the main module right after the unexpected errors' handlers, before the rest of the app's code
// evaluates, so the steps that follow are marked from the start; when that code started is `APP_CODE_STARTED`'s.
import { getCompileCacheDir } from 'node:module';
import { cpus, freemem, machine, totalmem, uptime } from 'node:os';
import { app, type BrowserWindow } from 'electron';
import type { CmClient } from '../cm/CmClient';
import { appLog } from '../diagnostics/appLog';
import { readCompileCacheState, removeOtherCompileCaches } from '../diagnostics/compileCacheFolders';
import { compileCacheKey } from '../diagnostics/compileCacheState';
import { machineText } from '../diagnostics/machineText';
import { processStartOf } from '../diagnostics/processStart';
import { startupRecordText, type StartupContext, type StartupFacts } from '../diagnostics/startupRecord';
import { APP_CODE_STARTED } from './appCodeStarted';
import { StartupTimeline } from './StartupTimeline';

const now = (): number => performance.timeOrigin + performance.now();

/**
 * This launch's start-up, written to the log file once the first screen showed (docs/architecture/main-process.md
 * "Start-up"). Times run from when the OS created the process (`process.getCreationTime`), which comes before
 * Electron and Node start, where the OS tells it precisely; Node's own start (`performance.timeOrigin`) is its first
 * step, and where it isn't, what they run from (`processStartOf`).
 */
export const launchTimeline = new StartupTimeline({
  processStart: processStartOf({ platform: process.platform, creationTime: process.getCreationTime(), nodeStart: performance.timeOrigin }),
  now,
  schedule: (callback, ms) => {
    const timer = setTimeout(callback, ms);
    // Waiting to write the record is no reason to keep the app running.
    timer.unref();
    return () => clearTimeout(timer);
  },
  write: (facts) => void writeStartupRecord(facts),
});
launchTimeline.mark('nodeStarted', performance.timeOrigin);
launchTimeline.mark('appCodeStarted', APP_CODE_STARTED);

/**
 * Follows what the main module can't mark itself: Electron getting ready, the windows opened at launch (the first one's
 * steps), and the `cm shell`s started meanwhile, until the record is written.
 */
export function followLaunch(cm: Pick<CmClient, 'onShellStarting'>): void {
  void app.whenReady().then(() => launchTimeline.mark('appReady'));
  const followWindow = (_event: unknown, window: BrowserWindow): void => followLaunchWindow(window);
  app.on('browser-window-created', followWindow);
  const stopFollowingShells = cm.onShellStarting((starting) => launchTimeline.shellStarting(starting));
  launchTimeline.onFinished(() => {
    app.off('browser-window-created', followWindow);
    stopFollowingShells();
  });
}

/** A window opened at launch; the first one's steps are the record's (`mark` keeps each step's first time). */
function followLaunchWindow(window: BrowserWindow): void {
  const webContentsId = window.webContents.id;
  launchTimeline.launchWindow(webContentsId);
  launchTimeline.mark('windowCreated');
  window.once('ready-to-show', () => launchTimeline.mark('readyToShow'));
  window.once('show', () => launchTimeline.mark('windowShown'));
  window.once('closed', () => launchTimeline.windowClosed(webContentsId));
}

/**
 * Reads what the record says of the launch and the machine, now that the start-up ended (the first screen showed, or
 * not), and writes it; then removes the compile caches other versions left, which only the installed app does.
 */
async function writeStartupRecord(facts: StartupFacts): Promise<void> {
  const processors = cpus();
  const compileCache = { userDataFolder: app.getPath('userData'), cacheKey: compileCacheKey(app.getVersion(), process.versions.electron) };
  const context: StartupContext = {
    compileCache: await readCompileCacheState({ ...compileCache, enabled: getCompileCacheDir() !== undefined, judged: app.isPackaged }),
    packaged: app.isPackaged,
    machine: machineText({
      platform: process.platform,
      cpuModel: processors[0]?.model ?? '',
      cpuCount: processors.length,
      architecture: machine(),
      totalMemory: totalmem(),
      freeMemory: freemem(),
      uptimeSeconds: uptime(),
      gpu: { ...app.getGPUFeatureStatus() },
      // macOS and Windows only: undefined on Linux.
      translated: app.runningUnderARM64Translation === true,
      env: process.env,
    }),
  };
  appLog.write(startupRecordText(facts, context));
  if (app.isPackaged) await removeOtherCompileCaches(compileCache);
}
