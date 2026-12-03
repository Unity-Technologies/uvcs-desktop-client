import type { ApiMethod } from './apiMethods';

/**
 * How long an early answer waits for the page's call once its window opened (`expireUntaken`): a page asks within a
 * second of its window opening, and an answer older than this would be a stale read (a window closed at once, a page
 * that asked for something else).
 */
export const EARLY_ANSWER_MS = 5000;

type Schedule = (drop: () => void, ms: number) => void;

/** A call made early: its method and arguments, and the key the page's identical call finds it by (`callKey`). */
export interface EarlyCall {
  key: string;
  method: string;
  args: unknown[];
}

/** Who follows the early calls: the start-up record (`StartupTimeline`), which times each one. */
export interface EarlyCallWatch {
  /**
   * The call is about to run (its `cm` command may start a process, slow on Windows): returns what is handed its answer
   * once it runs.
   */
  starting(call: EarlyCall): (answer: Promise<unknown>) => void;
  /** The page made the same call and took the answer. */
  taken(key: string): void;
  /** Nobody took the answer in time, and it went. */
  expired(key: string): void;
}

export interface EarlyCallsOptions {
  /** Runs an answer's expiry later; tests run it by hand. */
  schedule?: Schedule;
  watch?: EarlyCallWatch;
}

const unrefTimeout: Schedule = (drop, ms) => void setTimeout(drop, ms).unref();

/**
 * API calls the main process makes before a window's page does (`readFirstScreen`), so their `cm` commands run while
 * the window is created and its page loads instead of after. The page's first call with the same method and arguments
 * takes the answer, in flight or done, instead of running again (`registerApi`); an answer nobody takes goes
 * `EARLY_ANSWER_MS` after the window opened (`expireUntaken`), however long Electron took to get ready before.
 */
export class EarlyCalls {
  private readonly answers = new Map<string, Promise<unknown>>();
  private expiring = false;

  private readonly schedule: Schedule;
  private readonly watch: EarlyCallWatch | undefined;

  constructor(
    private readonly methods: Map<string, ApiMethod>,
    { schedule = unrefTimeout, watch }: EarlyCallsOptions = {},
  ) {
    this.schedule = schedule;
    this.watch = watch;
  }

  /** Calls `method` (`<area>.<method>`) now, for a page to take its answer. */
  start(method: string, args: unknown[]): void {
    const call = this.methods.get(method);
    if (!call) throw new Error(`Unknown API method ${method}`);
    const key = callKey(method, args);
    const answered = this.watch?.starting({ key, method, args });
    const answer = (async () => call(...args))();
    // A failure is the page's to see when it asks, as if it had made the call; until then it is no unhandled one.
    answer.catch(() => {});
    this.answers.set(key, answer);
    answered?.(answer);
    if (this.expiring) this.expire(key, answer);
  }

  /** The window whose page takes the answers opened: each one not taken goes `EARLY_ANSWER_MS` from now. */
  expireUntaken(): void {
    this.expiring = true;
    for (const [key, answer] of this.answers) this.expire(key, answer);
  }

  private expire(key: string, answer: Promise<unknown>): void {
    this.schedule(() => {
      if (this.answers.get(key) !== answer) return;
      this.answers.delete(key);
      this.watch?.expired(key);
    }, EARLY_ANSWER_MS);
  }

  /**
   * Drops every answer not taken yet: another `cm` runs (`CmRuntime`'s `relocated`), so each was read from the one
   * before. A window that left the update screen within seconds would otherwise take that `cm`'s version as its own.
   */
  dropAll(): void {
    this.answers.clear();
  }

  /** The answer of the early call with this method and arguments, once; undefined when there is none. */
  take(method: string, args: unknown[]): Promise<unknown> | undefined {
    const key = callKey(method, args);
    const answer = this.answers.get(key);
    if (!answer) return undefined;
    this.answers.delete(key);
    this.watch?.taken(key);
    return answer;
  }
}

/** A call as one string: equal arguments give equal keys, whatever order their objects' keys come in. */
export function callKey(method: string, args: unknown[]): string {
  return JSON.stringify([method, args], (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value,
  );
}
