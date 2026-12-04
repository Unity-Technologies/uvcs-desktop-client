import type { CompileCacheState } from './compileCacheState';
import type { ProcessStart } from './processStart';
import { PAGE_STARTUP_STEPS, type FirstScreen, type PageStartupReport, type PageStartupStep } from '@shared/domain/startup';

/** The main process's start-up steps, in the order they come (docs/architecture/main-process.md "Start-up"). */
export const MAIN_STARTUP_STEPS = [
  'nodeStarted',
  'appCodeStarted',
  'settingsOpened',
  'mainModuleEvaluated',
  'appReady',
  'windowCreated',
  'readyToShow',
  'windowShown',
] as const;

export type MainStartupStep = (typeof MAIN_STARTUP_STEPS)[number];

/**
 * How the launch started, as the main process knows it before any window: setting up the app's own `cm`, a folder
 * named at launch (Windows and Linux), reopening a workspace (the focused window's, or the last one used), or none to
 * reopen, so the home screen's reads go ahead (a window reopened on a repository explored without a workspace too).
 */
export type LaunchKind = 'cmSetup' | 'namedFolder' | 'lastWorkspace' | 'homeScreen';

/**
 * A call read for the first window's page before it asks (`EarlyCalls`), mostly before the window exists; times in
 * milliseconds since the Unix epoch.
 */
export interface EarlyCallTiming {
  method: string;
  /** The workspace or folder the call read, when its first argument names one. */
  subject?: string;
  started: number;
  /** When its answer came; none while it still runs. */
  settled?: number;
  failed: boolean;
  /** When the page made the same call and took the answer. */
  taken?: number;
  /** Nobody took it in time, and it went (`EarlyCalls.expireUntaken`). */
  expired?: boolean;
}

/** A `cm shell` started during start-up, until it answered its first command (`CmShellSession.start`). */
export interface ShellStartTiming {
  directory: string;
  started: number;
  /** When it answered, or failed to; none while it still starts. */
  answered?: number;
  failed: boolean;
}

/** Why the record was written: the first screen showed, nothing more came in time, or the window closed first. */
export type StartupEnding = 'shown' | 'timedOut' | 'windowClosed';

/** What the start-up record tells, as `StartupTimeline` gathered it; every time in milliseconds since the Unix epoch. */
export interface StartupFacts {
  /** What every step's time counts from (`processStartOf`): when the OS created the process, or when Node started. */
  processStart: ProcessStart;
  launch: LaunchKind;
  /** Starting the first screen's reads ahead failed, so the page read it as it opened. */
  readAheadFailed: boolean;
  /** The settings were opened for the first time, and the official client's imported (`importLegacySettings`). */
  firstRun: boolean;
  mainSteps: Partial<Record<MainStartupStep, number>>;
  page: PageStartupReport | null;
  earlyCalls: EarlyCallTiming[];
  shellStarts: ShellStartTiming[];
  ending: StartupEnding;
  /** When the record was decided on. */
  endedAt: number;
}

/**
 * What is read about the launch and the machine once the first screen showed: what Node's compile cache held
 * (`compileCacheStateOf`), whether the app is the installed one, and the machine's lines (`machineText`).
 */
export interface StartupContext {
  compileCache: CompileCacheState;
  packaged: boolean;
  machine: string[];
}

const MAIN_STEP_LABELS: Record<MainStartupStep, string> = {
  nodeStarted: 'Node.js started',
  appCodeStarted: 'app code started',
  settingsOpened: 'settings opened',
  mainModuleEvaluated: 'main module evaluated',
  appReady: 'Electron ready',
  windowCreated: 'window created',
  readyToShow: 'ready to show',
  windowShown: 'window shown',
};

const PAGE_STEP_LABELS: Record<PageStartupStep, string> = {
  codeStarted: 'page code started',
  firstRender: 'first render',
  firstPaint: 'first paint',
  firstContentfulPaint: 'first contentful paint',
  firstScreenRead: 'first screen data read',
  firstScreenPainted: 'first screen painted with its data',
};

const PAGE_LOAD_STARTED = 'page load started';

const STEPS_HEADING: Record<ProcessStart['from'], string> = {
  process: 'Steps, in ms after the process started:',
  nodeOnLinux: 'Steps, in ms after Node.js started (Linux tells when the process started only to the second):',
  nodeWithoutProcessStart: 'Steps, in ms after Node.js started (the OS gave no usable time for when the process started):',
};

/** What the first screen's data line says once its frame with the data painted. */
const DATA_SHOWN_WORDS: Record<FirstScreen, string> = {
  workspace: 'the workspace showed its changes',
  repository: "the repository's window showed",
  home: 'the home screen showed its workspaces',
  cmSetup: 'the setup screen showed',
};

/** The first screens, as the record names them. */
const SCREEN_NAMES: Record<FirstScreen, string> = {
  workspace: 'the workspace',
  repository: "the repository's window",
  home: 'the home screen',
  cmSetup: 'the setup screen',
};

const LAUNCH_WORDS: Record<LaunchKind, string> = {
  cmSetup: "setting up the app's own cm",
  namedFolder: 'opening a folder named at launch',
  lastWorkspace: 'reopening a workspace',
  homeScreen: 'no workspace to reopen',
};

const COMPILE_CACHE_WORDS: Record<CompileCacheState, string> = {
  fresh: 'warm (compile cache from an earlier launch of this version)',
  stale: 'cold (compile cache only from another version)',
  none: 'cold (no compile cache yet)',
  off: 'no compile cache',
  notJudged: 'compile cache not judged',
};

/**
 * How the launch started (`LaunchKind`), from what the main module read ahead, or tried to (`readFirstScreenAhead`:
 * null when the launch names a folder or `cm` isn't set up).
 */
export function launchKindOf({ cmReady, namesAFolder, readAhead }: { cmReady: boolean; namesAFolder: boolean; readAhead: { workspacePath: string | undefined; failed?: boolean } | null }): LaunchKind {
  if (!cmReady) return 'cmSetup';
  if (namesAFolder) return 'namedFolder';
  return readAhead?.workspacePath ? 'lastWorkspace' : 'homeScreen';
}

interface TimedStep {
  label: string;
  at: number;
}

/**
 * The launch's start-up record (docs/architecture/main-process.md "The start-up record"): how long the app took to load
 * (`loadedAt`), or where a start-up that never got there ended; when the first screen's data showed, apart, since that
 * time is `cm`'s (a large workspace's status) more than the app's; every step of the main process and the page in the order
 * they came, the `cm` reads started ahead of the window and its `cm shell`s, then the launch and the machine. Times are
 * milliseconds after the OS created the process.
 */
export function startupRecordText(facts: StartupFacts, context: StartupContext): string {
  const steps = timedSteps(facts);
  const loaded = facts.ending === 'shown' ? loadedAt(facts) : undefined;
  const data = loaded ? dataLine(facts) : undefined;
  return [
    `${headline(facts, steps, loaded)} · ${LAUNCH_WORDS[facts.launch]}${facts.readAheadFailed ? ' (reading it ahead failed)' : ''}`,
    ...(data ? [data] : []),
    STEPS_HEADING[facts.processStart.from],
    ...steps.map((step) => `${column(step.at)}  ${step.label}`),
    ...cmLines(facts),
    launchLine(facts, context),
    ...context.machine,
  ].join('\n');
}

/** Every step reached, main's and the page's, in the order they came, as times after the process started. */
function timedSteps(facts: StartupFacts): TimedStep[] {
  const since = (time: number): number => time - facts.processStart.at;
  const steps: TimedStep[] = [];
  for (const step of MAIN_STARTUP_STEPS) {
    const time = facts.mainSteps[step];
    // Counted from Node's start, its own step is 0.
    if (time === undefined || (step === 'nodeStarted' && facts.processStart.from !== 'process')) continue;
    const firstRun = step === 'settingsOpened' && facts.firstRun ? " (first run: imported the official client's settings)" : '';
    steps.push({ label: MAIN_STEP_LABELS[step] + firstRun, at: since(time) });
  }
  const { page } = facts;
  if (page) {
    steps.push({ label: PAGE_LOAD_STARTED, at: since(page.timeOrigin) });
    for (const step of PAGE_STARTUP_STEPS) {
      const time = page.steps[step];
      if (time !== undefined) steps.push({ label: PAGE_STEP_LABELS[step], at: since(page.timeOrigin + time) });
    }
  }
  // Stable: steps at the same time keep the order they're listed in.
  return steps.sort((a, b) => a.at - b.at);
}

/** How long the app took to load (`loadedAt`), or where the start-up ended and why. */
function headline(facts: StartupFacts, steps: TimedStep[], loaded: { at: number; words: string } | undefined): string {
  if (loaded) return `Start-up took ${whole(loaded.at)} ms: ${loaded.words}`;
  const last = steps.at(-1);
  const lastStep = last ? `its last step was ${last.label}, at ${whole(last.at)} ms` : 'no step was reached';
  const endedAt = whole(facts.endedAt - facts.processStart.at);
  if (facts.ending === 'timedOut') return `Start-up didn't finish within ${endedAt} ms: ${lastStep}`;
  if (facts.ending === 'windowClosed') return `Start-up ended at ${endedAt} ms as the window closed: ${lastStep}`;
  // The page reports after its window's `ready-to-show`, which comes before `show`: true when the record was decided.
  return `Start-up ended at ${endedAt} ms without its window showing: ${lastStep}`;
}

/**
 * When the app was loaded, as its user sees it, after the process started: the window shown with its first screen
 * painted, whichever came last. No `cm` time counts: what `cm` takes, starting or answering (the workspace's status
 * above all), is `cm`'s, told in the record's `cm` lines and the first screen's data line (`dataLine`).
 */
function loadedAt({ page, mainSteps, processStart }: StartupFacts): { at: number; words: string } | undefined {
  const shown = mainSteps.windowShown;
  if (!page || shown === undefined) return undefined;
  const painted = page.steps.firstContentfulPaint ?? page.steps.firstPaint;
  const at = Math.max(shown, painted === undefined ? shown : page.timeOrigin + painted) - processStart.at;
  return { at, words: `${SCREEN_NAMES[page.firstScreen]} showed${painted === undefined ? ', but painted no frame (hidden or covered)' : ''}` };
}

/**
 * When the first screen's data showed: the workspace's changes or the home screen's workspaces, which wait for `cm`'s
 * answers (a large workspace's status takes seconds). None for a screen timed by its first paint, which reads nothing
 * of its own first. Told only once the app loaded (`loadedAt`).
 */
function dataLine(facts: StartupFacts): string | undefined {
  const { page, processStart } = facts;
  if (!page || TIMED_BY_FIRST_PAINT.includes(page.firstScreen)) return undefined;
  const since = (time: number): number => whole(page.timeOrigin + time - processStart.at);
  const { firstScreenPainted, firstScreenRead } = page.steps;
  if (firstScreenPainted !== undefined) {
    if (tookAFailedRead(facts)) return `First screen's data: a read failed; ${SCREEN_NAMES[page.firstScreen]} showed its error at ${since(firstScreenPainted)} ms`;
    return `First screen's data: ${DATA_SHOWN_WORDS[page.firstScreen]} at ${since(firstScreenPainted)} ms`;
  }
  if (firstScreenRead !== undefined) return `First screen's data: read at ${since(firstScreenRead)} ms; the window painted no frame after it (hidden or covered)`;
  return `First screen's data: not shown when the record was written, at ${whole(facts.endedAt - processStart.at)} ms`;
}

/**
 * Whether the page took the answer of a read ahead that failed: its first screen shows an error, not its data. A failed
 * answer nobody took doesn't count: the page read that again.
 */
function tookAFailedRead({ earlyCalls }: StartupFacts): boolean {
  return earlyCalls.some((call) => call.failed && call.taken !== undefined);
}

/**
 * The screens with no data line: the setup screen reads nothing, and what a repository's window reads first isn't its
 * own data (the page's `isTimedByItsData`).
 */
const TIMED_BY_FIRST_PAINT: readonly FirstScreen[] = ['cmSetup', 'repository'];

/** The reads started for the first screen before its page asked, and the `cm shell`s started meanwhile, in the order they started. */
function cmLines(facts: StartupFacts): string[] {
  const since = (time: number | undefined, width?: number): string => column(time === undefined ? undefined : time - facts.processStart.at, width);
  const span = (start: number, end: number | undefined): string => `${since(start)} → ${since(end, END_WIDTH)}`;
  const lines = [
    ...facts.earlyCalls.map((call) => ({ started: call.started, line: `${span(call.started, call.settled)}  ${earlyCallWords(call, since)}` })),
    ...facts.shellStarts.map((shell) => ({ started: shell.started, line: `${span(shell.started, shell.answered)}  ${shellWords(shell)}` })),
  ].sort((a, b) => a.started - b.started);
  return lines.length === 0 ? [] : ['cm, for the first screen (start → end):', ...lines.map(({ line }) => line)];
}

function earlyCallWords(call: EarlyCallTiming, since: (time: number) => string): string {
  const read = call.subject ? `${call.method} for ${call.subject}` : call.method;
  const outcome = call.settled === undefined ? ', still running' : call.failed ? ' failed' : '';
  if (call.taken !== undefined) return `${read}${outcome}, asked by the page at ${since(call.taken).trim()}`;
  if (call.expired) return `${read}${outcome}, never asked for: it expired`;
  return `${read}${outcome}, not asked for yet`;
}

function shellWords(shell: ShellStartTiming): string {
  if (shell.answered === undefined) return `cm shell in ${shell.directory}, still starting`;
  return shell.failed ? `cm shell in ${shell.directory} failed to start` : `cm shell in ${shell.directory} answered its first command`;
}

function launchLine(facts: StartupFacts, context: StartupContext): string {
  const parts = [COMPILE_CACHE_WORDS[context.compileCache], ...(facts.firstRun ? ['first run'] : []), context.packaged ? 'packaged' : 'not packaged'];
  return `Launch: ${parts.join(' · ')}`;
}

/** A step's time is right-aligned in a column this wide (start-ups of minutes still fit), a span's end in a narrower one. */
const TIME_WIDTH = 8;
const END_WIDTH = 6;

/** A time right-aligned in a column, `…` when it never came. */
function column(ms: number | undefined, width = TIME_WIDTH): string {
  return (ms === undefined ? '…' : String(whole(ms))).padStart(width);
}

function whole(ms: number): number {
  return Math.round(ms);
}
