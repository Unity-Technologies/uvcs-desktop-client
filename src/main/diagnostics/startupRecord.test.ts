import { describe, expect, it } from 'vitest';
import { launchKindOf, startupRecordText, type StartupContext, type StartupFacts } from './startupRecord';

/** The process started at this time since the Unix epoch: every time below is this plus the ms the record shows. */
const START = 1_780_000_000_000;
const at = (ms: number): number => START + ms;
/** The page's navigation started 300 ms after the process. */
const PAGE_ORIGIN = at(300);

const CONTEXT: StartupContext = { compileCache: 'fresh', packaged: true, machine: ['Machine: Apple M4 Max × 16 · 64 GB, 20 GB free · system up 2 h'] };

function facts(parts: Partial<StartupFacts> = {}): StartupFacts {
  return {
    processStart: { at: START, from: 'process' },
    launch: 'lastWorkspace',
    readAheadFailed: false,
    firstRun: false,
    mainSteps: {
      nodeStarted: at(30),
      appCodeStarted: at(48),
      settingsOpened: at(52),
      mainModuleEvaluated: at(70),
      appReady: at(140),
      windowCreated: at(185),
      readyToShow: at(455),
      windowShown: at(470),
    },
    page: {
      timeOrigin: PAGE_ORIGIN,
      firstScreen: 'workspace',
      steps: { codeStarted: 110, firstRender: 140, firstPaint: 150, firstContentfulPaint: 150, firstScreenRead: 200, firstScreenPainted: 212 },
    },
    earlyCalls: [
      { method: 'system.cmVersion', started: at(66), settled: at(160), failed: false, taken: at(440) },
      { method: 'workspaces.info', subject: '/Users/ana/game', started: at(67), settled: at(380), failed: false, taken: at(441) },
      { method: 'pendingChanges.list', subject: '/Users/ana/game', started: at(68), settled: at(500), failed: false, taken: at(442) },
    ],
    shellStarts: [
      { directory: '/Users/ana/game', started: at(67), answered: at(1020), failed: false },
      { directory: '/Users/ana/game', started: at(67), answered: at(1031), failed: false },
    ],
    ending: 'shown',
    endedAt: at(600),
    ...parts,
  };
}

describe('startupRecordText', () => {
  it('says how long the first screen took to show its data, then every step in order, in ms after the process started', () => {
    expect(startupRecordText(facts(), CONTEXT)).toBe(
      [
        'Start-up took 512 ms: the workspace showed its changes · reopening a workspace',
        'Steps, in ms after the process started:',
        '      30  Node.js started',
        '      48  app code started',
        '      52  settings opened',
        '      70  main module evaluated',
        '     140  Electron ready',
        '     185  window created',
        '     300  page load started',
        '     410  page code started',
        '     440  first render',
        '     450  first paint',
        '     450  first contentful paint',
        '     455  ready to show',
        '     470  window shown',
        '     500  first screen data read',
        '     512  first screen painted with its data',
        'cm, for the first screen (start → end):',
        '      66 →    160  system.cmVersion, asked by the page at 440',
        '      67 →    380  workspaces.info for /Users/ana/game, asked by the page at 441',
        '      67 →   1020  cm shell in /Users/ana/game answered its first command',
        '      67 →   1031  cm shell in /Users/ana/game answered its first command',
        '      68 →    500  pendingChanges.list for /Users/ana/game, asked by the page at 442',
        'Launch: warm (compile cache from an earlier launch of this version) · packaged',
        'Machine: Apple M4 Max × 16 · 64 GB, 20 GB free · system up 2 h',
      ].join('\n'),
    );
  });

  it("counts from Node's start where the process's own start isn't precise, and says so", () => {
    const text = startupRecordText(facts({ processStart: { at: at(30), from: 'nodeOnLinux' } }), CONTEXT).split('\n');
    expect(text[0]).toBe('Start-up took 482 ms: the workspace showed its changes · reopening a workspace');
    expect(text[1]).toBe('Steps, in ms after Node.js started (Linux tells when the process started only to the second):');
    expect(text[2]).toBe('      18  app code started');
    expect(startupRecordText(facts({ processStart: { at: at(30), from: 'nodeWithoutProcessStart' } }), CONTEXT).split('\n')[1]).toBe(
      'Steps, in ms after Node.js started (the OS gave no usable time for when the process started):',
    );
  });

  it('tells a cold start after an update, when the compile cache holds only the version before', () => {
    expect(startupRecordText(facts(), { ...CONTEXT, compileCache: 'stale' })).toContain('Launch: cold (compile cache only from another version) · packaged');
  });

  it('says the first screen showed with a failed read when the page took a failed answer', () => {
    const earlyCalls = [{ method: 'pendingChanges.list', subject: '/Users/ana/game', started: at(68), settled: at(500), failed: true, taken: at(442) }];
    expect(startupRecordText(facts({ earlyCalls }), CONTEXT).split('\n')[0]).toBe('Start-up took 512 ms: the workspace showed, but a read for it failed · reopening a workspace');
    const home = { timeOrigin: PAGE_ORIGIN, firstScreen: 'home' as const, steps: { firstScreenPainted: 100 } };
    expect(startupRecordText(facts({ page: home, earlyCalls }), CONTEXT).split('\n')[0]).toBe('Start-up took 400 ms: the home screen showed, but a read for it failed · reopening a workspace');
  });

  it('ignores a failed answer the page never took, as it read that screen again', () => {
    const earlyCalls = [{ method: 'workspaces.info', subject: '/Users/ana/last', started: at(68), settled: at(90), failed: true, expired: true }];
    expect(startupRecordText(facts({ earlyCalls }), CONTEXT).split('\n')[0]).toBe('Start-up took 512 ms: the workspace showed its changes · reopening a workspace');
  });

  it('says when reading the first screen ahead failed', () => {
    expect(startupRecordText(facts({ readAheadFailed: true }), CONTEXT).split('\n')[0]).toBe(
      'Start-up took 512 ms: the workspace showed its changes · reopening a workspace (reading it ahead failed)',
    );
  });

  it("doesn't judge warm or cold for a build run from the repository", () => {
    expect(startupRecordText(facts(), { ...CONTEXT, compileCache: 'notJudged', packaged: false })).toContain('Launch: compile cache not judged · not packaged');
  });

  it('says a screen timed by its first paint reported without painting, as a hidden or covered window paints none', () => {
    const page = { timeOrigin: PAGE_ORIGIN, firstScreen: 'repository' as const, steps: { firstRender: 140 } };
    expect(startupRecordText(facts({ page }), CONTEXT).split('\n')[0]).toBe(
      "Start-up reported at 600 ms that the repository's window painted no frame (hidden or covered) · reopening a workspace",
    );
  });

  it('names the first run, a cold start and a build run from the repository', () => {
    const text = startupRecordText(facts({ firstRun: true }), { ...CONTEXT, compileCache: 'none', packaged: false });
    expect(text).toContain('      52  settings opened (first run: imported the official client\'s settings)');
    expect(text).toContain('Launch: cold (no compile cache yet) · first run · not packaged');
  });

  it('tells a read ahead that failed, one nobody asked for that expired, and those still running', () => {
    const text = startupRecordText(
      facts({
        earlyCalls: [
          { method: 'system.cmVersion', started: at(66), settled: at(160), failed: true, taken: at(440) },
          { method: 'workspaces.info', started: at(67), settled: at(380), failed: false, expired: true },
          { method: 'pendingChanges.list', started: at(68), failed: false },
        ],
        shellStarts: [
          { directory: '/Users/ana/game', started: at(67), answered: at(90), failed: true },
          { directory: '/Users/ana/game', started: at(67), failed: false },
        ],
      }),
      CONTEXT,
    );
    expect(text).toContain('      66 →    160  system.cmVersion failed, asked by the page at 440');
    expect(text).toContain('      67 →    380  workspaces.info, never asked for: it expired');
    expect(text).toContain('      68 →      …  pendingChanges.list, still running, not asked for yet');
    expect(text).toContain('      67 →     90  cm shell in /Users/ana/game failed to start');
    expect(text).toContain('      67 →      …  cm shell in /Users/ana/game, still starting');
  });

  it('says the home screen showed its workspaces', () => {
    const text = startupRecordText(facts({ launch: 'homeScreen', page: { timeOrigin: PAGE_ORIGIN, firstScreen: 'home', steps: { firstScreenPainted: 100 } } }), CONTEXT);
    expect(text.split('\n')[0]).toBe('Start-up took 400 ms: the home screen showed its workspaces · no workspace to reopen');
  });

  it("times a repository's window by its first contentful paint, as it reads nothing of its own first", () => {
    const page = { timeOrigin: PAGE_ORIGIN, firstScreen: 'repository' as const, steps: { firstPaint: 90, firstContentfulPaint: 95 } };
    expect(startupRecordText(facts({ launch: 'homeScreen', page }), CONTEXT).split('\n')[0]).toBe("Start-up took 395 ms: the repository's window showed · no workspace to reopen");
  });

  it('times the setup screen by its first contentful paint, as it reads nothing', () => {
    const page = { timeOrigin: PAGE_ORIGIN, firstScreen: 'cmSetup' as const, steps: { firstPaint: 90, firstContentfulPaint: 95 } };
    const text = startupRecordText(facts({ launch: 'cmSetup', page, earlyCalls: [], shellStarts: [] }), CONTEXT);
    expect(text.split('\n')[0]).toBe('Start-up took 395 ms: the setup screen showed · setting up the app\'s own cm');
    expect(text).not.toContain('cm, for the first screen');
  });

  it('says where a start-up that never showed its first screen ended, and why', () => {
    const steps = { nodeStarted: at(30), appCodeStarted: at(48), appReady: at(140), windowCreated: at(185) };
    expect(startupRecordText(facts({ mainSteps: steps, page: null, ending: 'timedOut', endedAt: at(60_000) }), CONTEXT).split('\n')[0]).toBe(
      'Start-up didn\'t finish within 60000 ms: its last step was window created, at 185 ms · reopening a workspace',
    );
    expect(startupRecordText(facts({ mainSteps: steps, page: null, ending: 'windowClosed', endedAt: at(900) }), CONTEXT).split('\n')[0]).toBe(
      'Start-up ended at 900 ms as the window closed: its last step was window created, at 185 ms · reopening a workspace',
    );
  });

  it('says when the data was read when the window painted no frame after it, as a hidden or covered window paints none', () => {
    const page = { timeOrigin: PAGE_ORIGIN, firstScreen: 'workspace' as const, steps: { firstRender: 140, firstScreenRead: 200 } };
    expect(startupRecordText(facts({ page }), CONTEXT).split('\n')[0]).toBe(
      'Start-up read the first screen\'s data in 500 ms; the window painted no frame after it (hidden or covered) · reopening a workspace',
    );
  });

  it('tells a page that reported no first screen painted as not finished', () => {
    const page = { timeOrigin: PAGE_ORIGIN, firstScreen: 'workspace' as const, steps: { firstRender: 140 } };
    expect(startupRecordText(facts({ page }), CONTEXT).split('\n')[0]).toBe(
      'Start-up ended at 600 ms without its first screen\'s data: its last step was window shown, at 470 ms · reopening a workspace',
    );
  });
});

describe('launchKindOf', () => {
  it('tells the setup screen, a folder named at launch, a workspace reopened and none apart, by what was read ahead or tried to be', () => {
    expect(launchKindOf({ cmReady: false, namesAFolder: true, readAhead: null })).toBe('cmSetup');
    expect(launchKindOf({ cmReady: true, namesAFolder: true, readAhead: null })).toBe('namedFolder');
    expect(launchKindOf({ cmReady: true, namesAFolder: false, readAhead: { workspacePath: '/Users/ana/game' } })).toBe('lastWorkspace');
    expect(launchKindOf({ cmReady: true, namesAFolder: false, readAhead: { workspacePath: '/Users/ana/game', failed: true } })).toBe('lastWorkspace');
    expect(launchKindOf({ cmReady: true, namesAFolder: false, readAhead: { workspacePath: undefined } })).toBe('homeScreen');
  });
});
