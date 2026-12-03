import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CmResult } from './CmResult';
import { CmShellPool, IDLE_DIRECTORY_MS } from './CmShellPool';
import { RecordReader } from './formatRecords';
import { textLimitOf } from './outputLimit';
import type { OutputReading } from './outputReading';

/** A session whose commands finish when the test says so. */
class FakeSession {
  static created: FakeSession[] = [];
  readonly ran: string[] = [];
  readonly readings: (OutputReading | undefined)[] = [];
  disposed = false;
  started = false;
  answerFirstCommand = (): void => {};
  private starting: Promise<void> | null = null;
  private readonly running: { command: string; finish: (result: CmResult) => void }[] = [];

  constructor(readonly cwd: string) {
    FakeSession.created.push(this);
  }

  get pendingCount(): number {
    return this.running.length + (this.starting ? 1 : 0);
  }

  get isReady(): boolean {
    return this.started;
  }

  /** Until the test calls `answerFirstCommand`, the session is starting. */
  start(): Promise<void> {
    if (this.started) return Promise.resolve();
    this.starting ??= new Promise((resolve) => {
      this.answerFirstCommand = () => {
        this.started = true;
        this.starting = null;
        resolve();
      };
    });
    return this.starting;
  }

  run(args: string[], reading?: OutputReading): Promise<CmResult> {
    this.ran.push(args.join(' '));
    this.readings.push(reading);
    return new Promise((finish) => this.running.push({ command: args.join(' '), finish }));
  }

  finish(command: string): void {
    const index = this.running.findIndex((running) => running.command === command);
    this.running.splice(index, 1)[0]!.finish({ output: command, exitCode: 0 });
  }

  /** Settles once the test closes the session (`close`): a real one's process takes a moment to exit. */
  closed: Promise<void> = Promise.resolve();
  close = (): void => undefined;
  dispose(): Promise<void> {
    this.disposed = true;
    return this.closed;
  }

  /** From now on, a dispose settles only once the test calls `close`. */
  closesLate(): void {
    this.closed = new Promise((resolve) => (this.close = resolve));
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

let pool: CmShellPool;
beforeEach(() => {
  FakeSession.created = [];
  pool = new CmShellPool('cm', { createSession: (cwd) => new FakeSession(cwd) });
});
afterEach(() => {
  pool.disposeAll();
  vi.useRealTimers();
});

describe('CmShellPool', () => {
  it('runs a command in the first session to be free, so a slow one holds up nothing', async () => {
    const slow = pool.run('/wk', ['status']);
    void pool.run('/wk', ['status', '--header']);
    const next = pool.run('/wk', ['getworkspacefrompath']);
    const [first, second] = FakeSession.created;
    expect(FakeSession.created).toHaveLength(2);

    second!.finish('status --header');
    await settle();
    expect(second!.ran).toEqual(['status --header', 'getworkspacefrompath']);
    second!.finish('getworkspacefrompath');
    await expect(next).resolves.toEqual({ output: 'getworkspacefrompath', exitCode: 0 });

    first!.finish('status');
    await expect(slow).resolves.toMatchObject({ output: 'status' });
  });

  it('hands the session how to read the output of each command', () => {
    const streamed = { stream: new RecordReader((fields) => fields) };
    const operation = { text: textLimitOf('operation') };
    void pool.run('/wk', ['find', 'branch'], streamed);
    void pool.run('/wk', ['undo', 'a.txt'], operation);
    expect(FakeSession.created.flatMap((session) => session.readings)).toEqual([streamed, operation]);
  });

  it('keeps sessions apart per directory', () => {
    void pool.run('/a', ['status']);
    void pool.run('/b', ['status']);
    expect(FakeSession.created.map((session) => session.cwd)).toEqual(['/a', '/b']);
  });

  it('lets the sessions of a directory go once it has been idle a while, and starts new ones when needed', async () => {
    vi.useFakeTimers();
    void pool.run('/wk', ['status']);
    const [session] = FakeSession.created;
    vi.advanceTimersByTime(IDLE_DIRECTORY_MS * 2);
    expect(session!.disposed).toBe(false);

    session!.finish('status');
    await vi.advanceTimersByTimeAsync(IDLE_DIRECTORY_MS - 1000);
    void pool.run('/wk', ['status']);
    session!.finish('status');
    await vi.advanceTimersByTimeAsync(IDLE_DIRECTORY_MS - 1000);
    expect(session!.disposed).toBe(false);

    await vi.advanceTimersByTimeAsync(1000);
    expect(session!.disposed).toBe(true);
    void pool.run('/wk', ['status']);
    expect(FakeSession.created).toHaveLength(2);
  });
  it('is not ready in a directory until one of its sessions answered', () => {
    expect(pool.isReady('/wk')).toBe(false);
    pool.warmUp('/wk');
    expect(pool.isReady('/wk')).toBe(false);
    expect(FakeSession.created).toHaveLength(2);

    FakeSession.created[1]!.answerFirstCommand();
    expect(pool.isReady('/wk')).toBe(true);
    expect(pool.isReady('/other')).toBe(false);
  });

  it('tells each session it starts, and whether it answered its first command, once: the start-up record times them', async () => {
    const starting: { cwd: string; answered: Promise<boolean> }[] = [];
    pool = new CmShellPool('cm', { createSession: (cwd) => new FakeSession(cwd), sessionStarting: (session) => starting.push(session) });

    pool.warmUp('/wk');
    pool.warmUp('/wk');
    expect(starting.map(({ cwd }) => cwd)).toEqual(['/wk', '/wk']);

    FakeSession.created[0]!.answerFirstCommand();
    expect(await starting[0]!.answered).toBe(true);
  });

  it('tells of a session before starting it, as starting its process can take a while', () => {
    const startingSeen: number[][] = [];
    pool = new CmShellPool('cm', {
      createSession: (cwd) => new FakeSession(cwd),
      sessionStarting: () => startingSeen.push(FakeSession.created.map((session) => session.pendingCount)),
    });

    pool.warmUp('/wk');

    expect(startingSeen).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('runs the commands waiting for a starting session as soon as it answered', async () => {
    pool.warmUp('/wk');
    const waiting = pool.run('/wk', ['status']);
    const [first] = FakeSession.created;
    expect(first!.ran).toEqual([]);

    first!.answerFirstCommand();
    await settle();
    expect(first!.ran).toEqual(['status']);
    first!.finish('status');
    await expect(waiting).resolves.toMatchObject({ output: 'status' });
  });

  it('is not ready again once an idle directory let its sessions go, until the new ones answer', async () => {
    vi.useFakeTimers();
    pool.warmUp('/wk');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    await vi.advanceTimersByTimeAsync(0);
    expect(pool.isReady('/wk')).toBe(true);

    await vi.advanceTimersByTimeAsync(IDLE_DIRECTORY_MS);
    expect(FakeSession.created.every((session) => session.disposed)).toBe(true);
    pool.warmUp('/wk');
    expect(pool.isReady('/wk')).toBe(false);
    expect(FakeSession.created).toHaveLength(4);
  });

  it("lets a released workspace's sessions go once their commands are done, and starts new ones when needed", async () => {
    const running = pool.run('/wk', ['status']);
    const [busy] = FakeSession.created;
    pool.release('/wk');
    expect(busy!.disposed).toBe(false);

    busy!.finish('status');
    await expect(running).resolves.toMatchObject({ output: 'status' });
    await settle();
    expect(busy!.disposed).toBe(true);
    void pool.run('/wk', ['status']);
    expect(FakeSession.created).toHaveLength(2);
  });

  it('names a directory a window shows, one that answers at once first, never one only commands ran in', () => {
    void pool.run('/other', ['status']);
    expect(pool.shownDirectory()).toBeUndefined();

    pool.show('/starting');
    pool.show('/ready');
    expect(pool.shownDirectory()).toBe('/starting');
    FakeSession.created.find((session) => session.cwd === '/ready')!.answerFirstCommand();
    expect(pool.shownDirectory()).toBe('/ready');

    pool.release('/ready');
    expect(pool.shownDirectory()).toBe('/starting');
  });

  it('names a directory shown for a while only for that long, then lets its sessions go, unless it is shown for good meanwhile', () => {
    vi.useFakeTimers();
    pool.show('/broken', { forMs: 1000 });
    pool.show('/wk', { forMs: 1000 });
    pool.show('/wk');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    expect(pool.shownDirectory()).toBe('/broken');

    vi.advanceTimersByTime(1000);
    expect(pool.shownDirectory()).toBe('/wk');
    expect(FakeSession.created.map((session) => [session.cwd, session.disposed])).toEqual([
      ['/broken', true],
      ['/broken', true],
      ['/wk', false],
      ['/wk', false],
    ]);
    pool.show('/wk', { forMs: 1000 });
    vi.advanceTimersByTime(1000);
    expect(pool.shownDirectory()).toBe('/wk');
  });

  it('still names a shown directory once its idle sessions were let go, so its next command starts them there', async () => {
    vi.useFakeTimers();
    pool.show('/wk');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    await vi.advanceTimersByTimeAsync(IDLE_DIRECTORY_MS);
    expect(FakeSession.created.every((session) => session.disposed)).toBe(true);

    expect(pool.shownDirectory()).toBe('/wk');
  });

  it('restarts the sessions: an idle one goes now, a busy one once its command is done, and later commands start new ones', async () => {
    const running = pool.run('/wk', ['status']);
    pool.warmUp('/wk');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    const [busy, idle] = FakeSession.created;
    await settle();

    pool.restartSessions();
    expect(idle!.disposed).toBe(true);
    expect(busy!.disposed).toBe(false);
    busy!.finish('status');
    await expect(running).resolves.toMatchObject({ output: 'status' });
    await settle();
    expect(busy!.disposed).toBe(true);

    pool.run('/wk', ['find', 'branch']).catch(() => {});
    expect(FakeSession.created.at(-1)!.ran).toEqual(['find branch']);
    expect([busy, idle]).not.toContain(FakeSession.created.at(-1));
  });

  it('restarts only the directories it is told to', async () => {
    pool.warmUp('/acme');
    pool.warmUp('/build');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    await settle();

    pool.restartSessions((cwd) => cwd === '/acme');

    expect(FakeSession.created.filter((session) => session.disposed).map((session) => session.cwd)).toEqual(['/acme', '/acme']);
  });

  it("starts a shown directory's new sessions as it restarts them, and runs what waited there", async () => {
    pool.show('/wk');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    await settle();
    void pool.run('/wk', ['status']);
    void pool.run('/wk', ['status', '--header']);
    const waiting = pool.run('/wk', ['find', 'branch']);
    const before = [...FakeSession.created];

    pool.restartSessions();
    const fresh = FakeSession.created.filter((session) => !before.includes(session));
    expect(fresh.map((session) => session.cwd)).toEqual(['/wk', '/wk']);
    fresh.forEach((session) => session.answerFirstCommand());
    await settle();
    expect(fresh.flatMap((session) => session.ran)).toEqual(['find branch']);
    fresh.find((session) => session.ran.length > 0)!.finish('find branch');
    await expect(waiting).resolves.toMatchObject({ output: 'find branch' });
  });

  it('ends every session, settling once each process closed, keeping the shown directories, whose sessions start again when asked', async () => {
    pool.show('/wk');
    pool.warmUp('/home');
    FakeSession.created.forEach((session) => session.answerFirstCommand());
    await settle();
    const before = [...FakeSession.created];

    before.forEach((session) => session.closesLate());
    let ended = false;
    const ending = pool.endSessions().then(() => (ended = true));
    expect(before.every((session) => session.disposed)).toBe(true);
    await settle();
    expect(ended).toBe(false);
    before.forEach((session) => session.close());
    await ending;
    expect(pool.shownDirectory()).toBe('/wk');

    pool.warmUpShown();
    const fresh = FakeSession.created.filter((session) => !before.includes(session));
    expect(fresh.map((session) => session.cwd)).toEqual(['/wk', '/wk']);
  });

  it("keeps a released workspace's sessions when a command comes before they are done", async () => {
    void pool.run('/wk', ['status']);
    const [session] = FakeSession.created;
    pool.release('/wk');
    void pool.run('/wk', ['status', '--header']);
    session!.finish('status');
    await settle();
    expect(session!.disposed).toBe(false);
  });
});
