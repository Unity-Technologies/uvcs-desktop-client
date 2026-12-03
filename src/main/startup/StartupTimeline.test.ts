import { describe, expect, it } from 'vitest';
import type { PageStartupReport } from '@shared/domain/startup';
import type { StartupFacts } from '../diagnostics/startupRecord';
import { callKey, type EarlyCall } from '../ipc/EarlyCalls';
import { STARTUP_RECORD_WAIT_MS, StartupTimeline } from './StartupTimeline';

const START = 1_780_000_000_000;
const FIRST_WINDOW = 7;
const REPORT: PageStartupReport = { timeOrigin: START + 300, firstScreen: 'workspace', steps: { firstScreenPainted: 212 } };

/** A timeline on a clock the test moves (`at`), its bounded wait run by hand (`timeOut`), and the facts it wrote. */
function timeline() {
  let clock = START;
  const written: StartupFacts[] = [];
  let timeOut = (): void => undefined;
  let waitMs = 0;
  const startup = new StartupTimeline({
    processStart: { at: START, from: 'process' },
    now: () => clock,
    schedule: (callback, ms) => {
      timeOut = callback;
      waitMs = ms;
      return () => (timeOut = () => undefined);
    },
    write: (facts) => void written.push(facts),
  });
  return { startup, written, at: (ms: number) => void (clock = START + ms), timeOut: () => timeOut(), waitMs: () => waitMs };
}

/** A call read ahead, as `EarlyCalls` tells it. */
function call(method: string, args: unknown[]): EarlyCall {
  return { key: callKey(method, args), method, args };
}

/** Lets the answers' `then`s run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('StartupTimeline', () => {
  it("keeps the first time of each step and writes the record once the first window's page reports", () => {
    const { startup, written, at } = timeline();
    at(48);
    startup.mark('appCodeStarted');
    at(52);
    startup.settingsOpened(true);
    startup.launched('lastWorkspace', false);
    at(185);
    startup.launchWindow(FIRST_WINDOW);
    startup.mark('windowCreated');
    at(190);
    startup.mark('windowCreated');
    expect(written).toEqual([]);

    at(600);
    startup.pageReported(FIRST_WINDOW, REPORT);

    expect(written).toEqual([
      {
        processStart: { at: START, from: 'process' },
        launch: 'lastWorkspace',
        readAheadFailed: false,
        firstRun: true,
        mainSteps: { appCodeStarted: START + 48, settingsOpened: START + 52, windowCreated: START + 185 },
        page: REPORT,
        earlyCalls: [],
        shellStarts: [],
        ending: 'shown',
        endedAt: START + 600,
      },
    ]);
  });

  it("times each call read ahead and each cm shell, by when their answers come, and what the page did with the call's", async () => {
    const { startup, written, at } = timeline();
    startup.launchWindow(FIRST_WINDOW);
    at(66);
    const version = call('system.cmVersion', []);
    const info = call('workspaces.info', ['/wk']);
    const changes = call('pendingChanges.list', ['/wk', { private: true }]);
    startup.starting(version)(Promise.resolve('11.0'));
    startup.starting(info)(Promise.reject(new Error('Not a workspace')));
    startup.starting(changes)(new Promise(() => undefined));
    startup.shellStarting({ cwd: '/wk', answered: Promise.resolve(true) });
    startup.shellStarting({ cwd: '/wk', answered: Promise.resolve(false) });
    at(160);
    await settle();
    at(440);
    startup.taken(version.key);
    startup.expired(info.key);

    startup.pageReported(FIRST_WINDOW, REPORT);

    expect(written[0]!.earlyCalls).toEqual([
      { method: 'system.cmVersion', started: START + 66, settled: START + 160, failed: false, taken: START + 440 },
      { method: 'workspaces.info', subject: '/wk', started: START + 66, settled: START + 160, failed: true, expired: true },
      { method: 'pendingChanges.list', subject: '/wk', started: START + 66, failed: false },
    ]);
    expect(written[0]!.shellStarts).toEqual([
      { directory: '/wk', started: START + 66, answered: START + 160, failed: false },
      { directory: '/wk', started: START + 66, answered: START + 160, failed: true },
    ]);
  });

  it('times a call from before it ran, as starting its cm command can take a while', () => {
    const { startup, written, at } = timeline();
    startup.launchWindow(FIRST_WINDOW);
    at(66);
    const answered = startup.starting(call('workspaces.list', []));
    at(150);
    answered(new Promise(() => undefined));

    startup.pageReported(FIRST_WINDOW, REPORT);

    expect(written[0]!.earlyCalls[0]!.started).toBe(START + 66);
  });

  it('tells apart two reads of one method by their arguments, as a folder opened from Finder reads its workspace after the last one', () => {
    const { startup, written, at } = timeline();
    startup.launchWindow(FIRST_WINDOW);
    const last = call('workspaces.info', ['/last']);
    const named = call('workspaces.info', ['/named']);
    startup.starting(last)(Promise.resolve({}));
    startup.starting(named)(Promise.resolve({}));
    at(440);

    startup.taken(named.key);
    startup.pageReported(FIRST_WINDOW, REPORT);

    expect(written[0]!.earlyCalls.map(({ subject, taken }) => ({ subject, taken }))).toEqual([
      { subject: '/last', taken: undefined },
      { subject: '/named', taken: START + 440 },
    ]);
  });

  it('takes the first report of the windows opened at launch, as the windows reopened show their screens in any order', () => {
    const { startup, written } = timeline();
    const repositoryReport: PageStartupReport = { ...REPORT, firstScreen: 'repository' };
    startup.launchWindow(FIRST_WINDOW);
    startup.launchWindow(8);

    startup.pageReported(8, repositoryReport);
    startup.pageReported(FIRST_WINDOW, REPORT);

    expect(written).toHaveLength(1);
    expect(written[0]!.page).toEqual(repositoryReport);
  });

  it("ignores a report from a window that didn't open at launch", () => {
    const { startup, written } = timeline();
    startup.launchWindow(FIRST_WINDOW);

    startup.pageReported(9, REPORT);

    expect(written).toEqual([]);
  });

  it('writes what it got when nothing more comes within its wait, once, and nothing after', () => {
    const { startup, written, at, timeOut, waitMs } = timeline();
    startup.launchWindow(FIRST_WINDOW);
    at(STARTUP_RECORD_WAIT_MS);

    timeOut();
    startup.pageReported(FIRST_WINDOW, REPORT);
    startup.mark('windowShown');

    expect(waitMs()).toBe(STARTUP_RECORD_WAIT_MS);
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ ending: 'timedOut', endedAt: START + STARTUP_RECORD_WAIT_MS, page: null, mainSteps: {} });
  });

  it('writes what it got as soon as every window opened at launch closed before any page reported', () => {
    const { startup, written, at, timeOut } = timeline();
    startup.launchWindow(FIRST_WINDOW);
    startup.launchWindow(8);
    at(900);

    startup.windowClosed(9);
    startup.windowClosed(8);
    expect(written).toEqual([]);
    startup.windowClosed(FIRST_WINDOW);
    timeOut();

    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ ending: 'windowClosed', endedAt: START + 900 });
  });

  it('tells when it finished, so what feeds it can stop', () => {
    const { startup } = timeline();
    const finished: string[] = [];
    startup.onFinished(() => finished.push('finished'));
    startup.launchWindow(FIRST_WINDOW);

    startup.pageReported(FIRST_WINDOW, REPORT);

    expect(finished).toEqual(['finished']);
  });
});
