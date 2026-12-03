import { CmShellSession } from './CmShellSession';
import type { CmResult } from './CmResult';
import type { OutputReading } from './outputReading';

const SESSIONS_PER_DIRECTORY = 2;
/** A directory no command ran in for this long lets its sessions go (a workspace no window shows anymore). */
export const IDLE_DIRECTORY_MS = 10 * 60_000;

type Session = Pick<CmShellSession, 'pendingCount' | 'isReady' | 'start' | 'run' | 'dispose'>;
type CreateSession = (cwd: string) => Session;

/**
 * A session starting in `cwd`, and whether it answered its first command (`CmShellSession.start`; about a second): what
 * the start-up record times (`CmClient.onShellStarting`).
 */
export interface ShellStarting {
  cwd: string;
  answered: Promise<boolean>;
}

export type ShellStartingListener = (starting: ShellStarting) => void;

export interface CmShellPoolOptions {
  /** Makes a session; tests pass fakes. */
  createSession?: CreateSession;
  /** Hears of each session the pool starts. */
  sessionStarting?: ShellStartingListener;
}

interface Waiting {
  args: string[];
  reading?: OutputReading;
  resolve: (result: CmResult) => void;
  reject: (error: Error) => void;
}

interface Directory {
  sessions: Session[];
  /** Commands waiting for a session to be free: the first one free takes the next, so a slow command holds up none. */
  waiting: Waiting[];
  idleTimer: NodeJS.Timeout | null;
  /** No window shows the workspace anymore: its sessions go as soon as their commands are done. */
  released: boolean;
}

/**
 * Keeps a few `cm shell` sessions per working directory so independent queries don't wait on each other, and lets
 * them go once the directory is idle, or as soon as no window shows its workspace (`release`): each one is a process
 * of about 100 MB.
 */
export class CmShellPool {
  private readonly directories = new Map<string, Directory>();
  /**
   * The directories windows show, in the order they were shown (`show`), kept even while their sessions are let go;
   * with the timer that ends a show for a while (`forMs`), null for one that lasts until `release`.
   */
  private readonly shown = new Map<string, NodeJS.Timeout | null>();

  private readonly createSession: CreateSession;
  private readonly sessionStarting: ShellStartingListener | undefined;

  constructor(cmPath: string, { createSession = (cwd) => new CmShellSession(cmPath, cwd), sessionStarting }: CmShellPoolOptions = {}) {
    this.createSession = createSession;
    this.sessionStarting = sessionStarting;
  }

  /** Runs `cm <args>` in a session of the directory, its output read as `reading` says (`CmShellSession.run`). */
  run(cwd: string, args: string[], reading?: OutputReading): Promise<CmResult> {
    const directory = this.directory(cwd);
    return new Promise((resolve, reject) => {
      directory.waiting.push({ args, reading, resolve, reject });
      this.dispatch(cwd, directory);
    });
  }

  /**
   * Whether a session in the directory answers commands at once. Otherwise they are starting (about a second), or not
   * started at all (`warmUp`), and a query is quicker as a process of its own meanwhile.
   */
  isReady(cwd: string): boolean {
    return this.directories.get(cwd)?.sessions.some((session) => session.isReady) ?? false;
  }

  /**
   * A directory a window shows (`show`, until `release`, or `forMs`), one whose sessions answer at once first; undefined when no
   * window shows any. Where a command that runs the same in any directory goes, so it starts no sessions in a directory
   * no window needs (`CmRunOptions.anyDirectory`).
   */
  shownDirectory(): string | undefined {
    const shown = [...this.shown.keys()];
    return shown.find((cwd) => this.isReady(cwd)) ?? shown[0];
  }

  /**
   * A window shows the directory's workspace: its sessions start now. Until `release`, or with `forMs` for that long at
   * most, then released, unless a show without it comes meanwhile: a window opening a workspace it hasn't watched yet,
   * which a broken or missing workspace never will be.
   */
  show(cwd: string, { forMs }: { forMs?: number } = {}): void {
    const previous = this.shown.get(cwd);
    if (previous) clearTimeout(previous);
    if (forMs === undefined || previous === null) {
      this.shown.set(cwd, null);
    } else {
      // Never watched (a broken or missing workspace): no window needs its sessions, so they go at once.
      const ending: NodeJS.Timeout = setTimeout(() => this.shown.get(cwd) === ending && this.release(cwd), forMs);
      // Ending a show is no reason to keep the app running.
      ending.unref();
      this.shown.set(cwd, ending);
    }
    this.warmUp(cwd);
  }

  /** Starts the sessions for a directory so the first queries there don't pay the startup cost. */
  warmUp(cwd: string): void {
    const directory = this.directory(cwd);
    const created: Session[] = [];
    while (directory.sessions.length + created.length < SESSIONS_PER_DIRECTORY) created.push(this.createSession(cwd));
    directory.sessions.push(...created);
    for (const session of directory.sessions) {
      // Told before it starts, as starting its process can take a while (on Windows above all).
      const told = created.includes(session) ? this.tellStarting(cwd) : undefined;
      const started = session.start();
      void started.then(() => told?.(session.isReady));
      // A session answering its first command is free for the commands waiting, and may leave the directory idle.
      void started.then(() => {
        if (this.directories.get(cwd) !== directory) return disposeWhenIdle(session);
        this.dispatch(cwd, directory);
        this.letGoWhenIdle(cwd, directory);
      });
    }
    this.letGoWhenIdle(cwd, directory);
  }

  /** Tells `sessionStarting` of a session about to start; returns what is told whether it answered its first command. */
  private tellStarting(cwd: string): ((answered: boolean) => void) | undefined {
    if (!this.sessionStarting) return undefined;
    let tell = (_answered: boolean): void => undefined;
    this.sessionStarting({ cwd, answered: new Promise((resolve) => (tell = resolve)) });
    return tell;
  }

  /** Lets a workspace's sessions go once the commands already asked for are done; a later command starts new ones. */
  release(cwd: string): void {
    this.forgetShown(cwd);
    const directory = this.directories.get(cwd);
    if (!directory) return;
    directory.released = true;
    this.letGoWhenIdle(cwd, directory);
  }

  /**
   * Replaces the sessions of the directories `restarts` picks (every one by default): an idle one goes now, a busy one
   * once its command is done (`disposeWhenIdle`). What waits, and every later command, runs in new sessions; a shown
   * directory's start now. A session keeps the sign-in it read as it started (`CmClient.restartShells`).
   */
  restartSessions(restarts: (cwd: string) => boolean = () => true): void {
    for (const [cwd, replaced] of [...this.directories]) {
      if (!restarts(cwd)) continue;
      this.directories.delete(cwd);
      if (replaced.idleTimer) clearTimeout(replaced.idleTimer);
      replaced.sessions.forEach(disposeWhenIdle);
      const waiting = replaced.waiting.splice(0);
      if (waiting.length === 0 && !this.shown.has(cwd)) continue;
      this.directory(cwd).waiting.push(...waiting);
      this.warmUp(cwd);
      this.dispatch(cwd, this.directory(cwd));
    }
  }

  /**
   * Ends every session now, keeping which directories windows show, for `warmUpShown`: the installed `cm` is about to be
   * replaced, and its sessions hold its files open (`CmClient.hold`, which first lets their commands end). Settles once
   * every session's process exited (`CmShellSession.dispose`).
   */
  async endSessions(): Promise<void> {
    const ended = [...this.directories.values()].flatMap((directory) => this.disposeDirectory(directory));
    this.directories.clear();
    await Promise.all(ended);
  }

  /** Starts the sessions of the directories windows show: after `endSessions`, on the `cm` that replaced the one before. */
  warmUpShown(): void {
    for (const cwd of this.shown.keys()) this.warmUp(cwd);
  }

  disposeAll(): void {
    [...this.shown.keys()].forEach((cwd) => this.forgetShown(cwd));
    for (const directory of this.directories.values()) this.disposeDirectory(directory);
    this.directories.clear();
  }

  private forgetShown(cwd: string): void {
    const ending = this.shown.get(cwd);
    if (ending) clearTimeout(ending);
    this.shown.delete(cwd);
  }

  private directory(cwd: string): Directory {
    let directory = this.directories.get(cwd);
    if (!directory) {
      directory = { sessions: [], waiting: [], idleTimer: null, released: false };
      this.directories.set(cwd, directory);
    }
    directory.released = false;
    if (directory.idleTimer) clearTimeout(directory.idleTimer);
    directory.idleTimer = null;
    return directory;
  }

  private dispatch(cwd: string, directory: Directory): void {
    while (directory.waiting.length > 0) {
      const session = this.freeSession(cwd, directory);
      if (!session) return;
      const { args, reading, resolve, reject } = directory.waiting.shift()!;
      session
        .run(args, reading)
        .then(resolve, reject)
        .finally(() => {
          if (this.directories.get(cwd) !== directory) return disposeWhenIdle(session);
          this.dispatch(cwd, directory);
          this.letGoWhenIdle(cwd, directory);
        });
    }
  }

  private freeSession(cwd: string, directory: Directory): Session | undefined {
    const idle = directory.sessions.find((session) => session.pendingCount === 0);
    if (idle || directory.sessions.length >= SESSIONS_PER_DIRECTORY) return idle;
    const created = this.createSession(cwd);
    directory.sessions.push(created);
    return created;
  }

  private letGoWhenIdle(cwd: string, directory: Directory): void {
    if (directory.waiting.length > 0 || directory.sessions.some((session) => session.pendingCount > 0)) return;
    const letGo = () => {
      this.disposeDirectory(directory);
      this.directories.delete(cwd);
    };
    if (directory.released) {
      letGo();
      return;
    }
    if (directory.idleTimer) return;
    directory.idleTimer = setTimeout(letGo, IDLE_DIRECTORY_MS);
    // Waiting to let the sessions go is no reason to keep the app running.
    directory.idleTimer.unref();
  }

  /** Ends the directory's sessions; what each `dispose` returns settles once its process exited. */
  private disposeDirectory(directory: Directory): Promise<void>[] {
    if (directory.idleTimer) clearTimeout(directory.idleTimer);
    directory.idleTimer = null;
    const ended = directory.sessions.map((session) => session.dispose());
    directory.waiting.splice(0).forEach((command) => command.reject(new Error('cm shell session was closed')));
    return ended;
  }
}

/** Ends a session that no directory holds anymore once it has nothing to run; a disposed session takes no more. */
function disposeWhenIdle(session: Session): void {
  if (session.pendingCount === 0) void session.dispose();
}
