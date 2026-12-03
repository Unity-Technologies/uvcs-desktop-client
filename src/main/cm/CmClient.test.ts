import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandLogEntry } from '@shared/events';
import { CmClient, OPENING_SHOW_MS, type CmRunners, type SignInGate } from './CmClient';
import { CmShellPool, type ShellStartingListener } from './CmShellPool';
import { CmError } from './CmError';
import { CmSignInError } from './CmSignInError';
import { WaitingForInputError } from './consolePrompts';
import type { SignInProblem } from '@shared/domain/signIn';
import { MAX_LOGGED_COMMAND_LINE } from '@shared/clipForLog';
import type { CmResult } from './CmResult';
import { RecordReader } from './formatRecords';
import { CmItemTooLargeError, CmOutputTooLargeError, textLimitOf } from './outputLimit';
import type { OutputReading } from './outputReading';
import { formatOutput } from './testing/cmOutput';
import { MAX_QUICK_WRITE_PATHS } from './longCommands';
import type { CmProcessOptions } from './runCmProcess';
import { SHELL_ARGS } from './shellCommandLine';
import { XmlElementReader } from './XmlElementReader';
import { LineReader } from './LineReader';

const CM_PATH = join('opt', 'plasticscm', 'cm');
const asFields = (fields: string[]) => fields;
const WORKSPACE = join(homedir(), 'wkspaces', 'game');
/** Created on first use, so it's under the run's own temp folder (`vitest.tempDirectory.ts`). */
const OUTSIDE_WORKSPACES = join(tmpdir(), 'outside-workspaces');

interface ProcessRun {
  cmPath: string;
  args: string[];
  options: CmProcessOptions;
}

type Answer = (options?: CmProcessOptions) => CmResult;

/** `done`, as a process prints it or, when it's a `cm shell` of its own (it reads a command line), with its result line. */
const doneAnswer: Answer = (options) => ({ output: options?.input ? 'done\nCommandResult 0\n' : 'done\n', exitCode: 0 });

/** A `CmClient` over fake runners: every process and shell command is recorded and answered with `answer`. */
function fakeClient({ warm = true, platform = 'linux' as NodeJS.Platform, answer = doneAnswer, outsideWorkspaces = OUTSIDE_WORKSPACES, answerLater = false } = {}) {
  const processes: ProcessRun[] = [];
  const shellCommands: { cwd: string; args: string[] }[] = [];
  const shellReadings: (OutputReading | undefined)[] = [];
  const pools: { cmPath: string; disposed: boolean; restarted: boolean; ended: number; ending: Promise<void>; shownWarmedAgain: number; shown: string[]; warmed: string[]; released: string[] }[] = [];
  /** With `answerLater`, the commands running, each answered when the test calls `answerRunning`. */
  const running: (() => void)[] = [];
  // An answer that throws (a stopped session) rejects, as the real runners do.
  const answered = <T>(result: () => T): Promise<T> => new Promise((resolve) => (answerLater ? running.push(() => resolve(result())) : resolve(result())));
  const runners: CmRunners = {
    runProcess: (cmPath, args, options) => {
      processes.push({ cmPath, args, options });
      return answered(() => printed(answer(options), options.reading));
    },
    createShellPool: (cmPath) => {
      const pool = { cmPath, disposed: false, restarted: false, ended: 0, ending: Promise.resolve(), shownWarmedAgain: 0, shown: [] as string[], warmed: [] as string[], released: [] as string[] };
      pools.push(pool);
      return {
        run: (cwd, args, reading) => {
          shellCommands.push({ cwd, args });
          shellReadings.push(reading);
          return answered(() => printed(answer(), reading));
        },
        isReady: () => warm,
        shownDirectory: () => pool.shown.find((cwd) => !pool.released.includes(cwd)),
        show: (cwd) => void pool.shown.push(cwd),
        warmUp: (cwd) => void pool.warmed.push(cwd),
        release: (cwd) => void pool.released.push(cwd),
        disposeAll: () => void (pool.disposed = true),
        restartSessions: () => void (pool.restarted = true),
        endSessions: () => {
          pool.ended++;
          return pool.ending;
        },
        warmUpShown: () => void pool.shownWarmedAgain++,
      };
    },
  };
  const cm = new CmClient(() => CM_PATH, outsideWorkspaces, platform, runners);
  const logged: CommandLogEntry[] = [];
  cm.onCommandLogged((entry) => logged.push(entry));
  const answerRunning = (): void => running.splice(0).forEach((answerOne) => answerOne());
  return { cm, processes, shellCommands, shellReadings, pools, logged, answerRunning };
}

/** What a runner gives for a command that printed `result.output`: streamed, its reader reads it, and the rest is its output. */
function printed(result: CmResult, reading: OutputReading | undefined): CmResult {
  if (!reading || !('stream' in reading)) return result;
  reading.stream.read(Buffer.from(result.output, 'utf8'));
  return { output: reading.stream.takeRest(), exitCode: result.exitCode };
}

/** The `CmError` a command fails with. */
async function failureOf(run: Promise<unknown>): Promise<CmError> {
  const error = await run.then(() => undefined, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(CmError);
  return error as CmError;
}

describe('CmClient routing', () => {
  afterEach(() => vi.useRealTimers());

  it('answers a quick read from a warm pooled cm shell, in the given workspace', async () => {
    const { cm, processes, shellCommands } = fakeClient();

    expect(await cm.query(['whoami'], { cwd: WORKSPACE })).toBe('done\n');

    expect(shellCommands).toEqual([{ cwd: WORKSPACE, args: ['whoami'] }]);
    expect(processes).toEqual([]);
  });

  it('runs a query in the home directory when no workspace is given', async () => {
    const { cm, shellCommands } = fakeClient();

    await cm.query(['whoami']);

    expect(shellCommands[0]?.cwd).toBe(homedir());
  });

  it('runs a query that answers the same anywhere in a workspace a window shows, starting no sessions in the home directory', async () => {
    const { cm, shellCommands, pools } = fakeClient();
    cm.show(WORKSPACE);

    await cm.query(['whoami'], { anyDirectory: true });

    expect(shellCommands).toEqual([{ cwd: WORKSPACE, args: ['whoami'] }]);
    expect(pools[0]?.warmed).not.toContain(homedir());
  });

  it('runs a query that answers the same anywhere in the home directory when no window shows a workspace', async () => {
    const { cm, shellCommands } = fakeClient();
    await cm.query(['status', '--header'], { cwd: WORKSPACE });
    shellCommands.length = 0;

    await cm.query(['whoami'], { anyDirectory: true });

    expect(shellCommands).toEqual([{ cwd: homedir(), args: ['whoami'] }]);
  });

  it('runs a query that answers the same anywhere in the home directory while the workspace warmed up at launch is not watched', async () => {
    const { cm, shellCommands } = fakeClient();
    // The first window's workspace, warmed up before its page says it shows it: a broken or missing one never does.
    cm.warmUp(WORKSPACE);

    await cm.query(['whoami'], { anyDirectory: true });

    expect(shellCommands).toEqual([{ cwd: homedir(), args: ['whoami'] }]);
  });

  it('runs a query that answers the same anywhere in the workspace the first window opens, then home if it never watches it', async () => {
    vi.useFakeTimers();
    const ranIn: string[] = [];
    const session = (cwd: string) => ({
      pendingCount: 0,
      isReady: true,
      start: async () => undefined,
      run: async () => (ranIn.push(cwd), { output: '', exitCode: 0 }),
      dispose: async () => undefined,
    });
    const runProcess = async () => ({ output: '', exitCode: 0 });
    const cm = new CmClient(() => CM_PATH, OUTSIDE_WORKSPACES, 'linux', { runProcess, createShellPool: (cmPath) => new CmShellPool(cmPath, { createSession: session }) });

    cm.showWhileOpening(WORKSPACE);
    await cm.query(['whoami'], { anyDirectory: true });
    // Its page found it broken, and went to the home screen.
    vi.advanceTimersByTime(OPENING_SHOW_MS);
    await cm.query(['whoami'], { anyDirectory: true });

    expect(ranIn).toEqual([WORKSPACE, homedir()]);
    cm.dispose();
  });

  it("runs a command naming its repository in the app's folder outside every workspace, even with one shown, creating it", async () => {
    const { cm, shellCommands, processes, logged } = fakeClient();
    cm.show(WORKSPACE);

    await cm.queryRecords(['find', 'branch', "on repository 'game@local'"], asFields, { outsideWorkspaces: true });
    await cm.executeRecords(['diff', 'br:/main@game@local'], asFields, { outsideWorkspaces: true });
    await cm.query(['status', '--header'], { cwd: WORKSPACE });

    expect(shellCommands.map(({ cwd }) => cwd)).toEqual([OUTSIDE_WORKSPACES, WORKSPACE]);
    expect(processes.map(({ options }) => options.cwd)).toEqual([OUTSIDE_WORKSPACES]);
    expect(existsSync(OUTSIDE_WORKSPACES)).toBe(true);
    // The log tells them apart, for the window exploring the repository to show its own (`ranInPlace`).
    expect(logged.map((entry) => entry.outsideWorkspaces ?? false)).toEqual([true, true, false]);
  });

  it('makes the folder outside every workspace again for a new process when it was deleted during the session', async () => {
    const outsideWorkspaces = join(mkdtempSync(join(tmpdir(), 'cm-client-')), 'outside-workspaces');
    const { cm, processes } = fakeClient({ outsideWorkspaces });
    await cm.executeRecords(['diff', 'br:/main@game@local'], asFields, { outsideWorkspaces: true });

    rmSync(outsideWorkspaces, { recursive: true });
    await cm.executeRecords(['diff', 'br:/task@game@local'], asFields, { outsideWorkspaces: true });

    expect(existsSync(outsideWorkspaces)).toBe(true);
    expect(processes.map(({ options }) => options.cwd)).toEqual([outsideWorkspaces, outsideWorkspaces]);
  });

  it('runs a query as a process of its own while no session of the directory is ready yet, and warms them up', async () => {
    const { cm, processes, shellCommands, pools } = fakeClient({ warm: false });

    await cm.query(['whoami'], { cwd: WORKSPACE });

    expect(shellCommands).toEqual([]);
    expect(processes).toMatchObject([{ cmPath: CM_PATH, args: ['whoami'], options: { cwd: WORKSPACE } }]);
    expect(pools[0]?.warmed).toEqual([WORKSPACE]);
  });

  it.each([
    ['cancellable', { signal: new AbortController().signal }],
    ['streamed', { onOutputLine: () => undefined }],
  ])('runs a %s query as a process of its own', async (_kind, options) => {
    const { cm, processes, shellCommands } = fakeClient();

    await cm.query(['fileinfo', 'a.cs'], options);

    expect(shellCommands).toEqual([]);
    expect(processes).toHaveLength(1);
  });

  it('runs a query whose arguments hold a quote or a line break as a process: a shell line cannot carry them', async () => {
    const { cm, processes, shellCommands } = fakeClient();

    await cm.query(['changeset', 'editcomment', 'cs:12', 'Fix the "jump" bug']);
    await cm.query(['changeset', 'editcomment', 'cs:12', 'First line\nSecond line']);

    expect(shellCommands).toEqual([]);
    expect(processes.map((run) => run.args.at(-1))).toEqual(['Fix the "jump" bug', 'First line\nSecond line']);
  });

  it.each([
    ['a transfer, however few files it names', ['checkin', join(WORKSPACE, 'a.cs')]],
    ['a recursive workspace write', ['undo', '-r', WORKSPACE]],
    ['a workspace write of many paths', ['undo', ...Array.from({ length: MAX_QUICK_WRITE_PATHS + 1 }, (_, i) => join(WORKSPACE, `f${i}.cs`))]],
  ])('keeps %s out of the pooled sessions', async (_kind, args) => {
    const { cm, processes, shellCommands } = fakeClient();

    await cm.query(args, { cwd: WORKSPACE });

    expect(shellCommands).toEqual([]);
    expect(processes).toHaveLength(1);
  });

  it('keeps an undo of a few files in the pooled sessions', async () => {
    const { cm, shellCommands } = fakeClient();

    await cm.query(['undo', join(WORKSPACE, 'a.cs'), join(WORKSPACE, 'b.cs')], { cwd: WORKSPACE });

    expect(shellCommands).toHaveLength(1);
  });

  it('always runs an execute as a process of its own, even with a warm pool', async () => {
    const { cm, processes, shellCommands } = fakeClient();

    await cm.execute(['version']);

    expect(shellCommands).toEqual([]);
    expect(processes).toMatchObject([{ args: ['version'], options: { cwd: homedir() } }]);
  });

  it('runs an operation in a cm shell of its own on macOS too, which ends with it', async () => {
    const { cm, processes } = fakeClient({ platform: 'darwin', answer: () => ({ output: 'CHANGESET cs:42@game@local\nCommandResult 0\n', exitCode: 0 }) });

    const output = await cm.execute(['checkin', join(WORKSPACE, 'a.cs')], { cwd: WORKSPACE });

    expect(processes).toMatchObject([{ args: SHELL_ARGS, options: { input: `checkin ${join(WORKSPACE, 'a.cs')}\nexit\n` } }]);
    expect(output).toBe('CHANGESET cs:42@game@local\n');
  });

  it('hands the process the cancellation signal, its kill signal and the output line listener', async () => {
    const { cm, processes } = fakeClient();
    const signal = new AbortController().signal;
    const onOutputLine = vi.fn();

    await cm.execute(['update'], { cwd: WORKSPACE, signal, killSignal: 'SIGKILL', onOutputLine });

    expect(processes[0]?.options).toEqual({ cwd: WORKSPACE, signal, killSignal: 'SIGKILL', onOutputLine: expect.any(Function), reading: { text: textLimitOf('operation') }, input: 'update\nexit\n' });
    processes[0]?.options.onOutputLine?.('Downloading');
    expect(onOutputLine).toHaveBeenCalledWith('Downloading');
  });
});

describe('CmClient command line too long for a process', () => {
  const manyPaths = Array.from({ length: 2000 }, (_, i) => join(WORKSPACE, 'Assets', 'Textures', `texture_${i}.png`));

  it('sends a checkin of thousands of paths through a cm shell of its own, as one command', async () => {
    const { cm, processes } = fakeClient({ answer: () => ({ output: 'CHANGESET cs:42@game@local\nCommandResult 0\n', exitCode: 0 }) });

    const output = await cm.execute(['checkin', ...manyPaths], { cwd: WORKSPACE });

    expect(processes).toHaveLength(1);
    expect(processes[0]?.args).toEqual(SHELL_ARGS);
    expect(processes[0]?.options.input).toBe(`checkin ${manyPaths.join(' ')}\nexit\n`);
    expect(output).toBe('CHANGESET cs:42@game@local\n');
  });

  it("streams the shell's output lines without its CommandResult line", async () => {
    const lines: string[] = [];
    const { cm } = fakeClient({
      answer: (options) => {
        options?.onOutputLine?.('Uploading');
        options?.onOutputLine?.('CommandResult 0');
        return { output: 'Uploading\nCommandResult 0\n', exitCode: 0 };
      },
    });

    await cm.execute(['checkin', ...manyPaths], { cwd: WORKSPACE, onOutputLine: (line) => lines.push(line) });

    expect(lines).toEqual(['Uploading']);
  });

  it("fails with the shell's command result when the command fails there", async () => {
    const { cm } = fakeClient({ answer: () => ({ output: 'Error: The item is locked.\nCommandResult 1\n', exitCode: 0 }) });

    await expect(cm.execute(['checkin', ...manyPaths], { cwd: WORKSPACE })).rejects.toMatchObject({
      message: 'The item is locked.',
      command: { exitCode: 1 },
    });
  });

  it('runs a text-printing process as a cm shell of its own on Windows, where a process prints in the console code page', async () => {
    const { cm, processes } = fakeClient({ platform: 'win32', answer: () => ({ output: 'Ñandú.txt\nCommandResult 0\n', exitCode: 0 }) });

    const output = await cm.execute(['getworkspacefrompath', 'Ñandú.txt', '--format={wkpath}'], { cwd: WORKSPACE });

    expect(processes[0]?.args).toEqual(SHELL_ARGS);
    expect(output).toBe('Ñandú.txt\n');
  });
});

describe('CmClient records', () => {
  const BRANCHES = formatOutput(['3', '/main'], ['37', '/main/tarea-ñ']);
  const toBranch = ([id = '', name = '']: string[]) => ({ id: Number(id), name });
  const listing = (output: string, exitCode = 0) => fakeClient({ answer: () => ({ output, exitCode }) });

  it('reads the records of a quick command from a warm pooled cm shell into what its caller builds of them', async () => {
    const { cm, shellCommands, processes, logged } = listing(BRANCHES);

    const branches = await cm.queryRecords(['find', 'branch', '--format=x'], toBranch, { cwd: WORKSPACE });

    expect(branches).toEqual([
      { id: 3, name: '/main' },
      { id: 37, name: '/main/tarea-ñ' },
    ]);
    expect(shellCommands).toEqual([{ cwd: WORKSPACE, args: ['find', 'branch', '--format=x', '--encoding=utf-8'] }]);
    expect(processes).toEqual([]);
    expect(logged).toMatchObject([{ commandLine: 'cm find branch --format=x --encoding=utf-8', exitCode: 0, viaShell: true, output: '' }]);
  });

  it('reads them from a process of its own while the pool is cold, as a query would run', async () => {
    const { cm, processes, shellCommands } = fakeClient({ warm: false, answer: () => ({ output: BRANCHES, exitCode: 0 }) });

    await expect(cm.queryRecords(['find', 'branch'], toBranch, { cwd: WORKSPACE })).resolves.toHaveLength(2);

    expect(shellCommands).toEqual([]);
    expect(processes[0]?.options.reading).toEqual({ stream: expect.any(RecordReader) });
  });

  it('reads the records of a slow command from a process of its own', async () => {
    const { cm, processes, shellCommands } = listing(formatOutput(['merge', '2', '5']));

    const merges = await cm.executeRecords(['find', 'merge'], ([type]) => type, { cwd: WORKSPACE });

    expect(merges).toEqual(['merge']);
    expect(shellCommands).toEqual([]);
    expect(processes.map(({ args }) => args)).toEqual([['find', 'merge', '--encoding=utf-8']]);
  });

  it('reads them from a cm shell of its own on Windows, its result line left out', async () => {
    const { cm, processes } = fakeClient({ platform: 'win32', warm: false, answer: () => ({ output: `${BRANCHES}CommandResult 0\n`, exitCode: 0 }) });

    const items = await cm.queryRecords(['ls', '--format=x'], toBranch, { cwd: WORKSPACE });

    expect(processes[0]?.args).toEqual(SHELL_ARGS);
    expect(items).toHaveLength(2);
  });

  it("fails with a CmError explained by the command's error, which the log shows", async () => {
    const error = 'Error: The branch br:/main/gone does not exist.\n';
    const { cm, logged } = listing(error, 1);

    await expect(failureOf(cm.queryRecords(['find', 'branch'], toBranch))).resolves.toMatchObject({
      message: 'The branch br:/main/gone does not exist.',
      command: { exitCode: 1, output: error.trim() },
    });
    expect(logged).toMatchObject([{ exitCode: 1, output: error.trim() }]);
  });

  it('fails with the result of a cm shell of its own when the command fails there', async () => {
    const { cm } = fakeClient({ platform: 'win32', warm: false, answer: () => ({ output: 'Error: The path is not in a workspace.\nCommandResult 1\n', exitCode: 0 }) });

    await expect(failureOf(cm.queryRecords(['ls', '--format=x'], toBranch))).resolves.toMatchObject({
      message: 'The path is not in a workspace.',
      command: { exitCode: 1 },
    });
  });
});

describe('CmClient output', () => {
  it('refuses to read a list as one string, before running anything or warming a session up', async () => {
    const { cm, processes, shellCommands, pools } = fakeClient();

    await expect(cm.query(['find', 'branch'], { cwd: WORKSPACE })).rejects.toThrow('cm find branch prints a list');
    await expect(cm.execute(['diff', 'cs:12'], { cwd: WORKSPACE })).rejects.toThrow('cm diff cs:12 prints a list');

    expect(processes).toEqual([]);
    expect(shellCommands).toEqual([]);
    expect(pools[0]?.warmed).toEqual([]);
  });

  it('refuses a command no one said how to read', async () => {
    const { cm, processes } = fakeClient();

    await expect(cm.execute(['purge', 'register'])).rejects.toThrow("cm purge register isn't in COMMAND_OUTPUTS");
    expect(processes).toEqual([]);
  });

  it("reads an answer whole, stopped past its limit, and keeps an operation's ends, in the shell and in a process", async () => {
    const { cm, processes, shellReadings } = fakeClient();

    await cm.query(['whoami']);
    await cm.query(['undo', 'a.cs'], { cwd: WORKSPACE });
    await cm.execute(['version']);
    await cm.execute(['update'], { cwd: WORKSPACE });

    expect(shellReadings).toEqual([{ text: textLimitOf('answer') }, { text: textLimitOf('operation') }]);
    expect(processes.map(({ options }) => options.reading)).toEqual([{ text: textLimitOf('answer') }, { text: textLimitOf('operation') }]);
  });

  it('reads a list printed one item a line as it arrives, a pooled shell\'s result line left out', async () => {
    const { cm, shellReadings } = fakeClient({ answer: () => ({ output: 'ana@corp.com\nbob@corp.com\n', exitCode: 0 }) });

    const names = await cm.queryLines(['listusers', 'local', '--onlyusers'], (line) => line);

    expect(names).toEqual(['ana@corp.com', 'bob@corp.com']);
    expect(shellReadings).toEqual([{ stream: expect.any(LineReader) }]);
  });

  it("reads them from a cm shell of its own on Windows, its result line left out", async () => {
    const { cm, processes } = fakeClient({ platform: 'win32', warm: false, answer: () => ({ output: 'ana@corp.com\nCommandResult 0\n', exitCode: 0 }) });

    await expect(cm.queryLines(['listusers', 'local', '--onlyusers'], (line) => line)).resolves.toEqual(['ana@corp.com']);
    expect(processes[0]?.args).toEqual(SHELL_ARGS);
  });

  it('reads the elements of an XML list as they arrive, into what its caller builds of each', async () => {
    const history = '<RevisionHistoriesResult><RevisionHistories><RevisionHistory><Revisions><Revision><ChangesetNumber>3</ChangesetNumber></Revision><Revision><ChangesetNumber>7</ChangesetNumber></Revision></Revisions></RevisionHistory></RevisionHistories></RevisionHistoriesResult>';
    const { cm, shellReadings } = fakeClient({ answer: () => ({ output: history, exitCode: 0 }) });

    const changesets = await cm.queryXmlElements(['history', 'a.cs', '--xml'], 'Revision', (revision) => revision.ChangesetNumber, { cwd: WORKSPACE });

    expect(changesets).toEqual(['3', '7']);
    expect(shellReadings).toEqual([{ stream: expect.any(XmlElementReader) }]);
  });
});

describe('CmClient arguments', () => {
  it('asks find and --xml output for UTF-8, in the shell and in a process', async () => {
    const { cm, processes, shellCommands } = fakeClient();

    await cm.queryRecords(['find', 'branch'], asFields);
    await cm.execute(['status', '--header', '--xml']);

    expect(shellCommands[0]?.args).toEqual(['find', 'branch', '--encoding=utf-8']);
    expect(processes[0]?.args).toEqual(['status', '--header', '--xml', '--encoding=utf-8']);
  });

  it('passes local paths decomposed on macOS, as cm reads them, and branch names as written', async () => {
    const macWorkspace = '/Users/jane/wkspaces/game';
    const composed = `${macWorkspace}/café.txt`;
    const { cm, shellCommands } = fakeClient({ platform: 'darwin' });

    await cm.query(['add', composed, 'br:/main/café'], { cwd: macWorkspace });

    expect(shellCommands[0]?.args).toEqual(['add', composed.normalize('NFD'), 'br:/main/café']);
  });

  it('passes local paths as written on other systems', async () => {
    const composed = join(WORKSPACE, 'café.txt');
    const { cm, shellCommands } = fakeClient({ platform: 'linux' });

    await cm.query(['add', composed], { cwd: WORKSPACE });

    expect(shellCommands[0]?.args).toEqual(['add', composed]);
  });
});

describe('CmClient failures', () => {
  it('fails with a CmError naming the command, its exit code, its output and its log entry', async () => {
    const output = 'Searching for changed items...\nError: The branch br:/main/task1 does not exist.\n';
    // A switch runs in a cm shell of its own, which prints the command's result after its output.
    const { cm, logged } = fakeClient({ answer: () => ({ output: `${output}CommandResult 1\n`, exitCode: 0 }) });

    const error = await failureOf(cm.query(['switch', 'br:/main/task1'], { cwd: WORKSPACE }));

    expect(error).toMatchObject({
      message: 'The branch br:/main/task1 does not exist.',
      command: {
        commandLine: 'cm switch br:/main/task1',
        exitCode: 1,
        output: output.trim(),
        logEntryId: logged[0]?.id,
      },
    });
  });

  it('hides passwords in the error, its command line and the command log', async () => {
    const output = 'Error: Authentication failed for https://dani:s3cret@github.com/acme/game.git\n';
    const { cm, logged } = fakeClient({ answer: () => ({ output, exitCode: 1 }) });

    const error = await failureOf(cm.execute(['sync', 'game@local', 'git', 'https://github.com/acme/game.git', '--user=dani', '--pwd=s3cret']));

    const everythingShown = JSON.stringify([error.message, error.command, logged]);
    expect(everythingShown).not.toContain('s3cret');
    expect(error.command.commandLine).toBe('cm sync game@local git https://github.com/acme/game.git --user=dani --pwd=•••');
  });

  it('keeps the whole command line in the error while the log clips it', async () => {
    const paths = Array.from({ length: 300 }, (_, i) => join(WORKSPACE, `file_${i}.cs`));
    const { cm, logged } = fakeClient({ warm: false, answer: () => ({ output: 'Error: locked\n', exitCode: 1 }) });

    const error = await failureOf(cm.execute(['checkout', ...paths]));

    expect(error.command.commandLine).toBe(`cm checkout ${paths.join(' ')}`);
    expect(logged[0]?.commandLine.length).toBeLessThan(error.command.commandLine.length);
    expect(logged[0]?.commandLine.startsWith(error.command.commandLine.slice(0, MAX_LOGGED_COMMAND_LINE))).toBe(true);
  });
});

describe('CmClient commands that end without an exit code', () => {
  it('logs a command that could not run, and fails with its error', async () => {
    const notFound = new Error('spawn cm ENOENT');
    const { cm, logged } = fakeClient({
      answer: () => {
        throw notFound;
      },
    });

    await expect(cm.execute(['version'])).rejects.toBe(notFound);

    expect(logged).toMatchObject([{ commandLine: 'cm version', exitCode: -1, viaShell: false, output: 'spawn cm ENOENT' }]);
  });

  it('leaves out of the log a command its caller cancelled: no failure to point at', async () => {
    const cancelled = new AbortController();
    const { cm, logged } = fakeClient({
      answer: () => {
        cancelled.abort();
        throw new Error('The operation was aborted');
      },
    });

    await expect(cm.execute(['update'], { signal: cancelled.signal })).rejects.toThrow('aborted');

    expect(logged).toEqual([]);
  });

  it('logs a command that gave up waiting, which is a failure to point at, not a cancellation', async () => {
    const timer = new AbortController();
    const { cm, logged } = fakeClient({
      answer: () => {
        timer.abort(new DOMException('No answer in time', 'TimeoutError'));
        throw new Error('The operation was aborted');
      },
    });

    await expect(cm.execute(['update'], { signal: timer.signal })).rejects.toThrow('aborted');

    expect(logged).toMatchObject([{ commandLine: 'cm update', exitCode: -1 }]);
  });

  it('logs a pooled command its session stopped', async () => {
    const { cm, logged } = fakeClient({
      answer: () => {
        throw new Error('cm is waiting for input ("Password:").');
      },
    });

    await expect(cm.query(['fileinfo', 'a.cs', '--xml'])).rejects.toThrow('waiting for input');

    expect(logged).toMatchObject([{ exitCode: -1, viaShell: true, output: 'cm is waiting for input ("Password:").' }]);
  });

  it('fails a command whose output was too large to read with a CmError naming it, to report from its details', async () => {
    const { cm, logged } = fakeClient({
      answer: () => {
        throw new CmOutputTooLargeError(4 * 1024 * 1024);
      },
    });

    const error = await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }));

    expect(error).toMatchObject({
      message: 'The command printed more than 4 MB, too much to read, and was stopped.',
      command: { commandLine: 'cm fileinfo a.cs --xml --encoding=utf-8', exitCode: -1, logEntryId: logged[0]?.id },
    });
  });

  it('fails a list whose item never ended with a CmError naming it, run as a process before its shell is ready', async () => {
    const { cm, logged, processes } = fakeClient({
      warm: false,
      answer: () => {
        throw new CmItemTooLargeError(16 * 1024 * 1024);
      },
    });

    const error = await failureOf(cm.queryRecords(['find', 'branch', '--format={name}'], (fields) => fields, { cwd: WORKSPACE }));

    expect(processes).toHaveLength(1);
    expect(error).toMatchObject({
      message: 'The command printed more than 16 MB without ending an item of its list, too much to read, and was stopped.',
      command: { commandLine: 'cm find branch --format={name} --encoding=utf-8', exitCode: -1, logEntryId: logged[0]?.id },
    });
  });
});

describe('CmClient command log', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-30T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('logs every command once, numbered, with where and how it ran and no output when it succeeded', async () => {
    const { cm, logged } = fakeClient();

    await cm.query(['whoami'], { cwd: WORKSPACE });
    await cm.execute(['version']);

    expect(logged).toEqual([
      { id: 1, commandLine: 'cm whoami', cwd: WORKSPACE, startedAt: Date.now(), durationMs: 0, exitCode: 0, viaShell: true, output: '' },
      { id: 2, commandLine: 'cm version', cwd: homedir(), startedAt: Date.now(), durationMs: 0, exitCode: 0, viaShell: false, output: '' },
    ]);
  });

  it('logs the command as cm ran it', async () => {
    const { cm, logged } = fakeClient();

    await cm.query(['fileinfo', 'a.cs', '--xml']);

    expect(logged[0]?.commandLine).toBe('cm fileinfo a.cs --xml --encoding=utf-8');
  });

  it('logs a failed command with its output', async () => {
    const { cm, logged } = fakeClient({ answer: () => ({ output: '  Error: no such label\n', exitCode: 1 }) });

    await cm.query(['label', 'delete', 'lb:v1']).catch(() => undefined);

    expect(logged).toMatchObject([{ commandLine: 'cm label delete lb:v1', exitCode: 1, output: 'Error: no such label' }]);
  });

  it('stops logging to a listener once it unsubscribes', async () => {
    const { cm } = fakeClient();
    const listener = vi.fn();
    const unsubscribe = cm.onCommandLogged(listener);

    await cm.query(['whoami']);
    unsubscribe();
    await cm.query(['whoami']);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('tells start listeners each command as cm gets it, with its completion', async () => {
    const { cm } = fakeClient();
    const started: { args: readonly string[]; cwd: string; finished: Promise<unknown> }[] = [];
    cm.onCommandStarted((command) => started.push(command));

    await cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE });

    expect(started).toMatchObject([{ args: ['fileinfo', 'a.cs', '--xml', '--encoding=utf-8'], cwd: WORKSPACE }]);
    await expect(started[0]?.finished).resolves.toEqual({ output: 'done\n', exitCode: 0 });
  });
});

describe('CmClient sessions', () => {
  it('warms up, shows and releases the sessions of a directory, warming up the home directory by default', () => {
    const { cm, pools } = fakeClient();

    cm.warmUp();
    cm.show(WORKSPACE);
    cm.release(WORKSPACE);

    expect(pools[0]).toMatchObject({ warmed: [homedir()], shown: [WORKSPACE], released: [WORKSPACE] });
  });

  it("tells its listeners each session its pools start, a pool made for another cm's included", () => {
    const listeners: ShellStartingListener[] = [];
    const locations = [CM_PATH, join('usr', 'local', 'bin', 'cm')];
    const cm = new CmClient(() => locations[0]!, OUTSIDE_WORKSPACES, 'linux', {
      runProcess: vi.fn(),
      createShellPool: (_cmPath, sessionStarting) => {
        listeners.push(sessionStarting);
        return { run: vi.fn(), isReady: () => false, shownDirectory: () => undefined, show: vi.fn(), warmUp: vi.fn(), release: vi.fn(), disposeAll: vi.fn(), restartSessions: vi.fn(), endSessions: async () => undefined, warmUpShown: vi.fn() };
      },
    });
    const starting: string[] = [];
    cm.onShellStarting(({ cwd }) => starting.push(cwd));

    listeners[0]!({ cwd: WORKSPACE, answered: Promise.resolve(true) });
    locations.shift();
    cm.relocate();
    listeners[1]!({ cwd: WORKSPACE, answered: Promise.resolve(true) });

    expect(starting).toEqual([WORKSPACE, WORKSPACE]);
  });

  it('starts over with new sessions when cm is found somewhere else', async () => {
    const locations = [CM_PATH, join('usr', 'local', 'bin', 'cm')];
    const processes: string[] = [];
    const pools: { cmPath: string; disposed: boolean }[] = [];
    const cm = new CmClient(() => locations[0]!, OUTSIDE_WORKSPACES, 'linux', {
      runProcess: async (cmPath) => {
        processes.push(cmPath);
        return { output: '', exitCode: 0 };
      },
      createShellPool: (cmPath) => {
        const pool = { cmPath, disposed: false };
        pools.push(pool);
        return { run: vi.fn(), isReady: () => false, shownDirectory: () => undefined, show: vi.fn(), warmUp: vi.fn(), release: vi.fn(), disposeAll: () => void (pool.disposed = true), restartSessions: vi.fn(), endSessions: async () => undefined, warmUpShown: vi.fn() };
      },
    });

    cm.relocate();
    expect(pools).toEqual([{ cmPath: CM_PATH, disposed: false }]);

    locations.shift();
    cm.relocate();
    await cm.execute(['version']);

    expect(pools).toEqual([
      { cmPath: CM_PATH, disposed: true },
      { cmPath: locations[0], disposed: false },
    ]);
    expect(cm.executable).toBe(locations[0]);
    expect(processes).toEqual([locations[0]]);
  });

  it('starts its sessions again once the cm at the same path was replaced by an update, and only then', () => {
    const { cm, pools } = fakeClient();

    cm.relocate();
    expect(pools).toMatchObject([{ restarted: false, disposed: false }]);

    cm.relocate({ replaced: true });
    expect(pools).toMatchObject([{ cmPath: CM_PATH, restarted: true, disposed: false }]);
  });

  it('ends every session on dispose', () => {
    const { cm, pools } = fakeClient();

    cm.dispose();

    expect(pools[0]?.disposed).toBe(true);
  });

  it('restarts the sessions in their directories, keeping the pool, once a sign-in changed', () => {
    const { cm, pools } = fakeClient();

    cm.restartShells();

    expect(pools).toMatchObject([{ restarted: true, disposed: false }]);
  });
});

const ENDED: SignInProblem = { kind: 'sessionEnded', server: 'acme@cloud', details: { commandLine: 'cm checkconnection acme@cloud', output: 'Error: The auth token expired. User: dev@acme.com.' } };

/**
 * A gate that knows `WORKSPACE` is on acme@cloud, learns `LEARNED` is on build:8087 when asked, refuses the servers in
 * `needsSignIn`, and confirms with `confirmed`.
 */
function fakeGate({ needsSignIn = [] as string[], confirmed = null as SignInProblem | null } = {}) {
  const confirms: string[] = [];
  const learned: string[] = [];
  const gate: SignInGate = {
    serverOf: (workspace, named) => named ?? (workspace === WORKSPACE ? 'acme@cloud' : undefined),
    learnServerOf: async (cwd) => {
      learned.push(cwd);
      return cwd === LEARNED ? 'build:8087' : undefined;
    },
    passes: (args) => args[0] === 'checkconnection',
    refusal: (server) => (needsSignIn.includes(server) ? { ...ENDED, server } : undefined),
    confirm: async (server, _startedAt, ranInShell) => {
      confirms.push(ranInShell ? `${server} (shell)` : server);
      return confirmed;
    },
  };
  return { gate, confirms, learned };
}

const LEARNED = join(homedir(), 'wkspaces', 'level');

/**
 * `cm shell` keeps a command's global options for every later command of the session: these would change who a pooled
 * shell signs in as, or the files it reads its sign-in from.
 */
const STICKY = [
  '--server=acme@cloud',
  '--username=ana',
  '--password=secret',
  '--token=t0k',
  '--workingmode=UPWorkingMode',
  '--clientconf=/c.conf',
  '-clientconf=/c.conf',
  '--tokensconf=/t.conf',
  '--cloudregionsconf=/r.conf',
  '--unityorgsconf=/u.conf',
  '--cacheserver=cache:8085',
  '-cacheserver=cache:8085',
  '--encryptmethod=AES256',
  '--encryptpassword=k3y',
  '--encryptserver=acme@cloud',
  '-wks=/wk',
  '-path=/elsewhere',
  // In any case, and bare, with its value in the next argument.
  '--UserName=ana',
  '--server',
];

describe('CmClient held while Unity Version Control updates', () => {
  /** Runs every callback already due, promises and their follow-ups: a held command must still not have started after them. */
  function settle(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
  }

  it('ends its shells, starts nothing while held, and runs what waited once resumed, starting the shown shells again', async () => {
    const { cm, pools, processes, shellCommands } = fakeClient();
    const resume = (await cm.hold())!;
    expect(pools[0]).toMatchObject({ ended: 1, disposed: false });

    const query = cm.query(['status', '--header'], { cwd: WORKSPACE });
    const operation = cm.execute(['update'], { cwd: WORKSPACE });
    const records = cm.queryRecords(['find', 'branch', '--format={name}#'], (fields) => fields, { cwd: WORKSPACE });
    cm.warmUp(WORKSPACE);
    cm.show(WORKSPACE);
    await settle();
    expect({ processes, shellCommands, warmed: pools[0]!.warmed, shown: pools[0]!.shown }).toEqual({ processes: [], shellCommands: [], warmed: [], shown: [] });

    resume();
    await expect(query).resolves.toBe('done\n');
    await operation;
    await records;
    expect(shellCommands.map((command) => command.args[0])).toEqual(['status', 'find']);
    // The update, a `cm shell` of its own.
    expect(processes).toHaveLength(1);
    expect(pools[0]).toMatchObject({ shown: [WORKSPACE], shownWarmedAgain: 1 });
  });

  it('lets the commands already running end first, queued shell commands too, and only then ends the shells', async () => {
    const { cm, pools, answerRunning } = fakeClient({ answerLater: true });
    const inFlight = cm.query(['status', '--header'], { cwd: WORKSPACE });
    const queued = cm.query(['whoami'], { cwd: WORKSPACE });
    await settle();

    let holding = false;
    const held = cm.hold().then((resume) => ((holding = true), resume));
    await settle();
    expect({ holding, ended: pools[0]!.ended }).toEqual({ holding: false, ended: 0 });

    answerRunning();
    await expect(inFlight).resolves.toBe('done\n');
    await expect(queued).resolves.toBe('done\n');
    const resume = await held;
    expect(pools[0]!.ended).toBe(1);
    resume!();
  });

  it('holds nothing while an operation runs in a process of its own, which may never end: it says so at once', async () => {
    const { cm, pools, shellCommands } = fakeClient({ answerLater: true });
    // Never answered: an operation stuck on the server.
    void cm.execute(['update'], { cwd: WORKSPACE });
    await settle();

    await expect(cm.hold()).resolves.toBeNull();
    expect(pools[0]!.ended).toBe(0);
    void cm.query(['status', '--header'], { cwd: WORKSPACE });
    await settle();
    expect(shellCommands).toHaveLength(1);
  });

  it('settles only once its shells’ processes ended, as they hold the files the installer replaces', async () => {
    const { cm, pools } = fakeClient();
    let closed = (): void => undefined;
    pools[0]!.ending = new Promise((resolve) => (closed = resolve));
    let holding = false;
    const held = cm.hold().then((resume) => ((holding = true), resume));
    await settle();
    expect({ holding, ended: pools[0]!.ended }).toEqual({ holding: false, ended: 1 });

    closed();
    (await held)!();
  });

  it('fails a held command whose time ran out as a running one does: an error of its own, logged', async () => {
    const { cm, logged } = fakeClient();
    const resume = (await cm.hold())!;
    const timer = new AbortController();
    const query = cm.query(['status', '--header'], { cwd: WORKSPACE, signal: timer.signal });

    timer.abort(new DOMException('No answer in time', 'TimeoutError'));
    const error = await query.then(() => undefined, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(DOMException);
    expect((error as Error).message).toBe('The cm command took too long and was stopped.');
    expect(logged).toMatchObject([{ commandLine: 'cm status --header', exitCode: -1 }]);
    resume();
  });

  it('stays held until every hold is resumed, each resume counting once', async () => {
    const { cm, shellCommands } = fakeClient();
    const first = (await cm.hold())!;
    const second = (await cm.hold())!;
    const query = cm.query(['status', '--header'], { cwd: WORKSPACE });

    first();
    first();
    await settle();
    expect(shellCommands).toEqual([]);

    second();
    await query;
    expect(shellCommands).toHaveLength(1);
  });

  it('gives up a held command its caller cancels, which never runs', async () => {
    const { cm, processes } = fakeClient();
    const resume = (await cm.hold())!;
    const cancel = new AbortController();
    const operation = cm.execute(['update'], { cwd: WORKSPACE, signal: cancel.signal });

    cancel.abort();
    await expect(operation).rejects.toMatchObject({ name: 'AbortError' });
    resume();
    await settle();
    expect(processes).toEqual([]);
  });
});

describe('CmClient options that stick to a cm shell', () => {
  it.each(STICKY)('refuses a quick command carrying %s before any shell runs it', async (option) => {
    const { cm, shellCommands, processes } = fakeClient();

    await expect(cm.query(['fileinfo', 'a.cs', '--xml', option], { cwd: WORKSPACE })).rejects.toThrow(option.split('=')[0]!.toLowerCase());
    await expect(cm.queryRecords(['find', 'branch', '--format={name}', option], (fields) => fields, { cwd: WORKSPACE })).rejects.toThrow(option.split('=')[0]!.toLowerCase());
    await expect(cm.queryXmlElements(['history', 'a.cs', '--xml', option], 'Revision', (element) => element, { cwd: WORKSPACE })).rejects.toThrow(option.split('=')[0]!.toLowerCase());
    await expect(cm.queryLines(['listusers', 'acme@cloud', option], (line) => line, { cwd: WORKSPACE })).rejects.toThrow(option.split('=')[0]!.toLowerCase());

    expect([...shellCommands, ...processes]).toEqual([]);
  });

  it('runs the same command in a process of its own, where the option ends with it', async () => {
    const { cm, processes } = fakeClient();

    await cm.execute(['fileinfo', 'a.cs', '--xml', '--username=ana'], { cwd: WORKSPACE });

    expect(processes).toHaveLength(1);
  });

  it("refuses no longer an option cm doesn't have", async () => {
    const { cm, shellCommands } = fakeClient();

    await cm.query(['fileinfo', 'a.cs', '--xml', '--cachesrv=cache:8085'], { cwd: WORKSPACE });

    expect(shellCommands).toHaveLength(1);
  });

  it('runs quick commands whose values only look like those options', async () => {
    const { cm, shellCommands } = fakeClient();

    await cm.query(['fileinfo', 'docs/--server=notes.txt', '--xml'], { cwd: WORKSPACE });

    expect(shellCommands).toHaveLength(1);
  });
});

describe('CmClient sign-in gate', () => {
  it("runs no server command to a server that needs a sign-in, and logs it as not run so the log explains itself", async () => {
    const { cm, processes, shellCommands, logged } = fakeClient();
    cm.gateSignIns(fakeGate({ needsSignIn: ['acme@cloud'] }).gate);

    const error = await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }));

    expect(error).toBeInstanceOf(CmSignInError);
    expect((error as CmSignInError).problem).toEqual(ENDED);
    expect([...processes, ...shellCommands]).toEqual([]);
    expect(logged).toMatchObject([{ commandLine: 'cm fileinfo a.cs --xml --encoding=utf-8', exitCode: -1, notRun: true, output: 'Not run: sign in to acme@cloud first.' }]);
    expect(error.command.logEntryId).toBe(logged[0]?.id);
  });

  it('refuses every read to that server, however many, while it needs a sign-in', async () => {
    const { cm, processes, shellCommands } = fakeClient();
    cm.gateSignIns(fakeGate({ needsSignIn: ['acme@cloud'] }).gate);

    const reads = Array.from({ length: 5 }, () => cm.query(['fileinfo', 'b.cs', '--xml'], { cwd: WORKSPACE }).catch((error: unknown) => error));

    expect((await Promise.all(reads)).every((error) => error instanceof CmSignInError)).toBe(true);
    expect([...processes, ...shellCommands]).toEqual([]);
  });

  it("still runs local commands, another server's commands and the session check itself", async () => {
    const { cm, shellCommands, processes } = fakeClient();
    cm.gateSignIns(fakeGate({ needsSignIn: ['acme@cloud'] }).gate);

    await cm.query(['status', '--header', '--machinereadable', '--compact'], { cwd: WORKSPACE });
    await cm.query(['fileinfo', 'a.cs', '--xml'], { outsideWorkspaces: true, server: 'build.acme.com:8087' });
    await cm.execute(['checkconnection', 'acme@cloud'], { server: 'acme@cloud' });

    expect([...shellCommands, ...processes].map(({ args }) => args[0])).toEqual(['status', 'fileinfo', 'checkconnection']);
  });

  it("refuses a workspace header that asks the server for its branch's head", async () => {
    const { cm, shellCommands } = fakeClient();
    cm.gateSignIns(fakeGate({ needsSignIn: ['acme@cloud'] }).gate);

    expect(await failureOf(cm.query(['status', '--header', '--xml'], { cwd: WORKSPACE }))).toBeInstanceOf(CmSignInError);
    expect(shellCommands).toEqual([]);
  });

  it("never takes a command that runs in any directory for the shown workspace's: a glance at another workspace runs, and learns nothing", async () => {
    const { cm, shellCommands, processes } = fakeClient({ answer: () => ({ output: 'Error: The auth token expired. User: dev@acme.com.\n', exitCode: 1 }) });
    const { gate, learned } = fakeGate({ needsSignIn: ['acme@cloud'] });
    cm.gateSignIns(gate);
    cm.show(WORKSPACE);

    const error = await failureOf(cm.query(['status', '--header', '--xml', LEARNED], { anyDirectory: true }));

    expect([...shellCommands, ...processes].map(({ args }) => args.slice(0, 4))).toEqual([['status', '--header', '--xml', LEARNED]]);
    expect(error).not.toBeInstanceOf(CmSignInError);
    expect(learned).toEqual([]);
  });

  it('runs every command of a server it knows nothing of', async () => {
    const { cm, shellCommands } = fakeClient();
    cm.gateSignIns(fakeGate({ needsSignIn: ['acme@cloud'] }).gate);

    await cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: join(homedir(), 'elsewhere') });

    expect(shellCommands).toHaveLength(1);
  });

  it('fails a command that ran into a sign-in problem as one, once a check of its server confirmed it', async () => {
    const { cm, logged } = fakeClient({ answer: () => ({ output: 'Error: The auth token expired. User: dev@acme.com.\n', exitCode: 1 }) });
    const { gate, confirms } = fakeGate({ confirmed: ENDED });
    cm.gateSignIns(gate);

    const error = await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }));

    // A pooled shell's: the gate restarts the shells should the server turn out signed in.
    expect(confirms).toEqual(['acme@cloud (shell)']);
    expect(error).toBeInstanceOf(CmSignInError);
    expect(error.command).toMatchObject({ exitCode: 1, output: 'Error: The auth token expired. User: dev@acme.com.', logEntryId: logged[0]?.id });
  });

  it("fails as before when the server's session turns out fine: the sign-in was another server's, an xlink's", async () => {
    const { cm } = fakeClient({ answer: () => ({ output: 'Error: The auth token expired. User: dev@other.com.\n', exitCode: 1 }) });
    cm.gateSignIns(fakeGate({ confirmed: null }).gate);

    const error = await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }));

    expect(error).not.toBeInstanceOf(CmSignInError);
    expect(error.message).toBe('The auth token expired. User: dev@other.com.');
  });

  it('asks no check for a failure that says nothing of signing in', async () => {
    const { cm } = fakeClient({ answer: () => ({ output: 'Error: The branch does not exist.\n', exitCode: 1 }) });
    const { gate, confirms } = fakeGate({ confirmed: ENDED });
    cm.gateSignIns(gate);

    await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }));

    expect(confirms).toEqual([]);
  });

  it('tells a command stopped at a prompt as a sign-in problem of its server, once confirmed', async () => {
    const { cm } = fakeClient({
      answer: () => {
        throw new WaitingForInputError('Select your system [0-1]:');
      },
    });
    cm.gateSignIns(fakeGate({ confirmed: ENDED }).gate);

    expect(await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }))).toBeInstanceOf(CmSignInError);
  });

  it("learns a workspace's server with a local read when a command there fails for a sign-in before its header was read", async () => {
    const { cm } = fakeClient({ answer: () => ({ output: 'Error: The auth token expired. User: dev@acme.com.\n', exitCode: 1 }) });
    const { gate, confirms, learned } = fakeGate({ confirmed: { ...ENDED, server: 'build:8087' } });
    cm.gateSignIns(gate);

    const error = await failureOf(cm.query(['status', '--header', '--xml'], { cwd: LEARNED }));

    expect(learned).toEqual([LEARNED]);
    expect(confirms).toEqual(['build:8087 (shell)']);
    expect((error as CmSignInError).problem.server).toBe('build:8087');
  });

  it('learns nothing for a failure that says nothing of signing in', async () => {
    const { cm } = fakeClient({ answer: () => ({ output: 'Error: The branch does not exist.\n', exitCode: 1 }) });
    const { gate, learned } = fakeGate();
    cm.gateSignIns(gate);

    await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: LEARNED }));

    expect(learned).toEqual([]);
  });

  it('tells a command stopped at another question (a certificate to trust) as no sign-in problem, asking no check', async () => {
    const { cm } = fakeClient({
      answer: () => {
        throw new WaitingForInputError('Do you want to trust the server certificate? (Y)es / (N)o / (C)ancel:');
      },
    });
    const { gate, confirms } = fakeGate({ confirmed: ENDED });
    cm.gateSignIns(gate);

    expect(await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: WORKSPACE }))).not.toBeInstanceOf(CmSignInError);
    expect(confirms).toEqual([]);
  });

  it('fails a command stopped at a prompt of a server it knows nothing of with the command, never guessing a server', async () => {
    const { cm, logged } = fakeClient({
      answer: () => {
        throw new WaitingForInputError('Password:');
      },
    });
    const { gate, confirms, learned } = fakeGate({ confirmed: ENDED });
    cm.gateSignIns(gate);

    const error = await failureOf(cm.query(['fileinfo', 'a.cs', '--xml'], { cwd: join(homedir(), 'elsewhere') }));
    expect(learned).toEqual([join(homedir(), 'elsewhere')]);

    expect(error).not.toBeInstanceOf(CmSignInError);
    expect(error).toMatchObject({ message: 'cm is waiting for input ("Password:"). Check your credentials for this server.', command: { exitCode: -1, logEntryId: logged[0]?.id } });
    expect(confirms).toEqual([]);
  });
});
