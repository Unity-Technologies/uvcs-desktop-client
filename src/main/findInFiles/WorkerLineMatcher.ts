// Find in files matches in a worker thread (docs/features/find-in-files.md "Matching"): JavaScript can't interrupt a
// regular expression, so one that backtracks without end (`(a+)+$` on a long run of `a`s) would hold the main process,
// every window's commands with it, and Stop couldn't reach it. Here only the worker waits, and ending the match ends
// the worker. One worker is kept across searches, matching one file at a time; it is ended only when the search
// whose file it's matching stops (Stop, a new search replacing it) or the file takes past `MATCH_BUDGET_MS`, and the
// next file starts another.

import type { LineMatcher, MatchOutcome, MatchRequest } from './LineMatcher';
import type { MatchAnswer, MatchMessage } from './matchWorkerProtocol';

/**
 * The most a file's matching takes before it's given up, ending the search (`FindInFilesOutcome.endedBy`): most files
 * take a few milliseconds. Past it, the pattern backtracks without end.
 */
export const MATCH_BUDGET_MS = 3000;

/** A worker thread as the matcher uses it: `node:worker_threads`' `Worker`, or a test's. */
export interface MatchWorker {
  postMessage(message: MatchMessage): void;
  on(event: 'message', listener: (answer: MatchAnswer) => void): unknown;
  on(event: 'error', listener: (error: unknown) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  terminate(): Promise<number>;
}

interface Job {
  id: number;
  request: MatchRequest;
  signal: AbortSignal;
  resolve: (outcome: MatchOutcome) => void;
  stop: () => void;
}

interface WorkerLineMatcherOptions {
  /** Starts a worker running `matchWorker`. */
  startWorker: () => MatchWorker;
  budgetMs?: number;
  /** Tells why a worker failed (the console and the log file), once per app run: one that can't start fails every time. */
  log?: (text: string) => void;
}

export class WorkerLineMatcher implements LineMatcher {
  private readonly startWorker: () => MatchWorker;
  private readonly budgetMs: number;
  private worker: MatchWorker | null = null;
  private running: { job: Job; timer: ReturnType<typeof setTimeout> } | null = null;
  private readonly waiting: Job[] = [];
  private lastId = 0;
  private readonly log: (text: string) => void;
  private failureLogged = false;

  constructor({ startWorker, budgetMs = MATCH_BUDGET_MS, log = () => undefined }: WorkerLineMatcherOptions) {
    this.startWorker = startWorker;
    this.budgetMs = budgetMs;
    this.log = log;
  }

  match(request: MatchRequest, signal: AbortSignal): Promise<MatchOutcome> {
    if (signal.aborted) return Promise.resolve({ kind: 'stopped' });
    return new Promise((resolve) => {
      const job: Job = { id: ++this.lastId, request, signal, resolve, stop: () => this.stop(job) };
      signal.addEventListener('abort', job.stop, { once: true });
      this.waiting.push(job);
      this.next();
    });
  }

  /** Ends the worker: the app is quitting. */
  dispose(): void {
    this.endWorker();
  }

  private next(): void {
    if (this.running || this.waiting.length === 0) return;
    const job = this.waiting.shift()!;
    // Of the search stopping now, its abort not told to this file yet: never started.
    if (job.signal.aborted) return this.stop(job), this.next();
    const worker = this.worker ?? this.started();
    this.running = { job, timer: setTimeout(() => this.end(job, { kind: 'tooSlow' }, true), this.budgetMs) };
    worker.postMessage({ id: job.id, ...job.request });
  }

  private started(): MatchWorker {
    const worker = this.startWorker();
    worker.on('message', (answer) => {
      const job = this.running?.job;
      if (job?.id === answer.id) this.end(job, { kind: 'matched', lines: answer.lines, capped: answer.capped }, false);
    });
    // A worker that failed or ended by itself: the file it was matching fails, the next starts another.
    const failed = (): void => {
      if (this.worker !== worker) return;
      this.worker = null;
      const job = this.running?.job;
      if (job) this.end(job, { kind: 'failed' }, false);
    };
    worker.on('error', (error) => {
      if (!this.failureLogged) this.log(`Find in files' matching worker failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      this.failureLogged = true;
      failed();
    });
    worker.on('exit', failed);
    this.worker = worker;
    return worker;
  }

  /** A search stopped: its file matching is given up, ending the worker; one waiting is dropped. */
  private stop(job: Job): void {
    if (this.running?.job === job) return this.end(job, { kind: 'stopped' }, true);
    const at = this.waiting.indexOf(job);
    if (at !== -1) this.waiting.splice(at, 1);
    job.resolve({ kind: 'stopped' });
  }

  private end(job: Job, outcome: MatchOutcome, endWorker: boolean): void {
    clearTimeout(this.running!.timer);
    this.running = null;
    job.signal.removeEventListener('abort', job.stop);
    if (endWorker) this.endWorker();
    job.resolve(outcome);
    this.next();
  }

  private endWorker(): void {
    const worker = this.worker;
    this.worker = null;
    void worker?.terminate().catch(() => undefined);
  }
}
