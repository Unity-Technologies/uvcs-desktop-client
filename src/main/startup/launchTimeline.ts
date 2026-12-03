// Imported by the main module right after the unexpected errors' handlers, before the rest of the app's code
// evaluates: making the timeline here marks when the app's own code started.
import { readdir, stat } from 'node:fs/promises';
import { getCompileCacheDir } from 'node:module';
import { join } from 'node:path';
import { cpus, freemem, machine, totalmem, uptime } from 'node:os';
import { app, type BrowserWindow } from 'electron';
import type { CmClient } from '../cm/CmClient';
import { appLog } from '../diagnostics/appLog';
import { compileCacheStateOf, type CompileCacheState } from '../diagnostics/compileCacheState';
import { machineText } from '../diagnostics/machineText';
import { processStartOf } from '../diagnostics/processStart';
import { startupRecordText, type StartupContext, type StartupFacts } from '../diagnostics/startupRecord';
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
launchTimeline.mark('appCodeStarted');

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

/** Reads what the record says of the launch and the machine, now that the first screen showed, and writes it. */
async function writeStartupRecord(facts: StartupFacts): Promise<void> {
  const processors = cpus();
  const context: StartupContext = {
    compileCache: await compileCacheState(),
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
}

/**
 * What Node's compile cache (`boot.ts`) held from earlier launches, by its files' times against the running bundle's
 * (this module is bundled into it). A cache that can't be read counts as none.
 */
async function compileCacheState(): Promise<CompileCacheState> {
  const folder = getCompileCacheDir();
  if (!folder) return 'off';
  try {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
    const entriesModified = await Promise.all(files.map(async (file) => (await stat(file)).mtimeMs));
    return compileCacheStateOf({ enabled: true, entriesModified, bundleModified: (await stat(__filename)).mtimeMs });
  } catch {
    return 'none';
  }
}
