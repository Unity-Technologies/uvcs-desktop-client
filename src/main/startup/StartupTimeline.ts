import type { PageStartupReport } from '@shared/domain/startup';
import type { ShellStarting } from '../cm/CmShellPool';
import type { EarlyCallTiming, LaunchKind, MainStartupStep, ShellStartTiming, StartupEnding, StartupFacts } from '../diagnostics/startupRecord';
import type { ProcessStart } from '../diagnostics/processStart';
import type { EarlyCall, EarlyCallWatch } from '../ipc/EarlyCalls';

/**
 * How long a launch has to show its first screen before its record is written with what it got: a start-up stuck on
 * a slow `cm` or a page that never reports still says where it ended. Far beyond any start-up worth the name, so one
 * that is only slow still gets its whole record.
 */
export const STARTUP_RECORD_WAIT_MS = 60_000;

/** Runs `callback` in `ms`; returns what cancels it. */
type Schedule = (callback: () => void, ms: number) => () => void;

export interface StartupTimelineOptions {
  /** What every step's time counts from (`processStartOf`). */
  processStart: ProcessStart;
  /** The time now, in milliseconds since the Unix epoch, at the precision of `performance.now()`. */
  now: () => number;
  schedule: Schedule;
  /** Writes the record: called once, when the first screen showed, the window closed, or the wait ran out. */
  write: (facts: StartupFacts) => void;
}

/**
 * Gathers one launch's start-up (docs/architecture/main-process.md "Start-up"): when the main process reached each
 * step, the calls read ahead for the first screen (`EarlyCalls`, which it watches), the `cm shell`s started
 * meanwhile, and what the first page of the launch's windows to show its screen with its data reports. Then it hands
 * what it got to `write`, once: as that page reports, as the launch's windows all close before, or
 * `STARTUP_RECORD_WAIT_MS` after it was made. Taking a step is only reading the clock: nothing here may slow the start-up it times.
 */
export class StartupTimeline implements EarlyCallWatch {
  private readonly mainSteps: Partial<Record<MainStartupStep, number>> = {};
  /** By each call's key (`callKey`): a launch may read one method twice, for two places. */
  private readonly earlyCalls = new Map<string, EarlyCallTiming>();
  private readonly shellStarts: ShellStartTiming[] = [];
  private launch: LaunchKind = 'homeScreen';
  private readAheadFailed = false;
  private firstRun = false;
  /** The windows opened at launch (`launchWindow`) and not closed since. */
  private readonly launchWindows = new Set<number>();
  private finished = false;
  private readonly finishedListeners: (() => void)[] = [];
  private readonly cancelWait: () => void;

  constructor(private readonly options: StartupTimelineOptions) {
    this.cancelWait = options.schedule(() => this.finish('timedOut', null), STARTUP_RECORD_WAIT_MS);
  }

  /** The main process reached `step` now, or at `at`; only its first time counts. */
  mark(step: MainStartupStep, at = this.options.now()): void {
    if (this.finished || this.mainSteps[step] !== undefined) return;
    this.mainSteps[step] = at;
  }

  /** The settings are open; `firstRun` when the official client's were imported into them (`importLegacySettings`). */
  settingsOpened(firstRun: boolean): void {
    this.firstRun = firstRun;
    this.mark('settingsOpened');
  }

  /** How the launch started (`launchKindOf`), and whether starting its first screen's reads ahead failed. */
  launched(kind: LaunchKind, readAheadFailed: boolean): void {
    this.launch = kind;
    this.readAheadFailed = readAheadFailed;
  }

  starting({ key, method, args }: EarlyCall): (answer: Promise<unknown>) => void {
    const call: EarlyCallTiming = { method, ...subjectOf(args), started: this.options.now(), failed: false };
    if (!this.finished) this.earlyCalls.set(key, call);
    return (answer) => {
      const settled = (failed: boolean) => () => {
        call.settled = this.options.now();
        call.failed = failed;
      };
      answer.then(settled(false), settled(true));
    };
  }

  taken(key: string): void {
    const call = this.earlyCallOf(key);
    if (call) call.taken = this.options.now();
  }

  expired(key: string): void {
    const call = this.earlyCallOf(key);
    if (call) call.expired = true;
  }

  /** A `cm shell` starts (`CmClient.onShellStarting`). */
  shellStarting({ cwd, answered }: ShellStarting): void {
    if (this.finished) return;
    const shell: ShellStartTiming = { directory: cwd, started: this.options.now(), failed: false };
    this.shellStarts.push(shell);
    void answered.then((ready) => {
      shell.answered = this.options.now();
      shell.failed = !ready;
    });
  }

  /**
   * A window opened at launch, before the record was written: the launch reopens every window open when the app quit
   * (a workspace's, a repository's), in any order, so the first of their pages to show its screen ends the record.
   */
  launchWindow(webContentsId: number): void {
    if (!this.finished) this.launchWindows.add(webContentsId);
  }

  /** A page reports its start-up (`system.reportPageStartup`): the first of the launch's windows to report ends the record. */
  pageReported(webContentsId: number, report: PageStartupReport): void {
    if (this.launchWindows.has(webContentsId)) this.finish('shown', report);
  }

  /** A window closed: once every window opened at launch has, before any page reported, the record ends with what it got. */
  windowClosed(webContentsId: number): void {
    if (!this.launchWindows.delete(webContentsId)) return;
    if (this.launchWindows.size === 0) this.finish('windowClosed', null);
  }

  /** Called once the record was handed to `write`: what feeds the timeline can stop. */
  onFinished(listener: () => void): void {
    this.finishedListeners.push(listener);
  }

  private earlyCallOf(key: string): EarlyCallTiming | undefined {
    return this.finished ? undefined : this.earlyCalls.get(key);
  }

  private finish(ending: StartupEnding, page: PageStartupReport | null): void {
    if (this.finished) return;
    this.finished = true;
    this.cancelWait();
    this.options.write({
      processStart: this.options.processStart,
      launch: this.launch,
      readAheadFailed: this.readAheadFailed,
      firstRun: this.firstRun,
      mainSteps: { ...this.mainSteps },
      page,
      earlyCalls: [...this.earlyCalls.values()].map((call) => ({ ...call })),
      shellStarts: this.shellStarts.map((shell) => ({ ...shell })),
      ending,
      endedAt: this.options.now(),
    });
    this.finishedListeners.forEach((listener) => listener());
  }
}

/** What a read was for: the workspace (or folder) its first argument names, as `workspaces.info` and `pendingChanges.list` take. */
function subjectOf(args: unknown[]): { subject?: string } {
  return typeof args[0] === 'string' ? { subject: args[0] } : {};
}
