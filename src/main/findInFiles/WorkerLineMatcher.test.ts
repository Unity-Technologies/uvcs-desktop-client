import { EventEmitter, once } from 'node:events';
import type { Worker } from 'node:worker_threads';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatchRequest } from './LineMatcher';
import { answerMatch, type MatchMessage } from './matchWorkerProtocol';
import { startPatternWorker } from './testing/patternWorker';
import { MATCH_BUDGET_MS, WorkerLineMatcher, type MatchWorker } from './WorkerLineMatcher';

const NO_OPTIONS = { matchCase: false, wholeWord: false, regex: false };
const request = (text: string, query = 'speed'): MatchRequest => ({ versions: [{ side: 'after', text }], query, options: NO_OPTIONS, maxLines: 100 });

/**
 * Workers in the process: each answers as the real one does (`answerMatch`), on the next turn, unless told to hold
 * its answers, as one stuck on a pattern would. Counts the workers started and ended.
 */
function fakeWorkers() {
  const started: (EventEmitter & MatchWorker & { ended: boolean; held: MatchMessage[] })[] = [];
  let holding = false;
  const startWorker = (): MatchWorker => {
    const worker = Object.assign(new EventEmitter(), {
      ended: false,
      held: [] as MatchMessage[],
      postMessage: (message: MatchMessage) => {
        if (holding) return void worker.held.push(message);
        queueMicrotask(() => !worker.ended && worker.emit('message', answerMatch(message)));
      },
      terminate: async () => {
        worker.ended = true;
        worker.emit('exit');
        return 1;
      },
    });
    started.push(worker);
    return worker;
  };
  return { started, startWorker, hold: (hold: boolean) => (holding = hold) };
}

afterEach(() => void vi.useRealTimers());

describe('WorkerLineMatcher', () => {
  it('matches every file of a typing session’s searches in one worker, kept alive', async () => {
    const workers = fakeWorkers();
    const matcher = new WorkerLineMatcher({ startWorker: workers.startWorker });

    for (const query of ['s', 'sp', 'spe', 'speed']) {
      const search = new AbortController();
      const outcomes = await Promise.all(['float speed;', 'int maxSpeed;'].map((text) => matcher.match(request(text, query), search.signal)));
      expect(outcomes.map((outcome) => outcome.kind)).toEqual(['matched', 'matched']);
      // Replaced by the next search once its files were matched: nothing to end.
      search.abort();
    }

    expect(workers.started).toHaveLength(1);
    expect(workers.started[0]!.ended).toBe(false);
  });

  it('ends the worker when the search whose file it matches is replaced, and starts one for the next search', async () => {
    const workers = fakeWorkers();
    const matcher = new WorkerLineMatcher({ startWorker: workers.startWorker });
    const first = new AbortController();
    workers.hold(true);
    const stuck = matcher.match(request('aaaa', '(a+)+$'), first.signal);
    const waitingInFirst = matcher.match(request('more'), first.signal);

    first.abort();
    workers.hold(false);
    const next = await matcher.match(request('float speed;'), new AbortController().signal);

    expect([(await stuck).kind, (await waitingInFirst).kind, next.kind]).toEqual(['stopped', 'stopped', 'matched']);
    expect(workers.started.map((worker) => worker.ended)).toEqual([true, false]);
  });

  it("gives up a file past its time, counting it, and goes on with the next in a new worker", async () => {
    vi.useFakeTimers();
    const workers = fakeWorkers();
    const matcher = new WorkerLineMatcher({ startWorker: workers.startWorker });
    const search = new AbortController().signal;
    workers.hold(true);
    const slow = matcher.match(request('aaaa', '(a+)+$'), search);
    const after = matcher.match(request('float speed;'), search);

    workers.hold(false);
    await vi.advanceTimersByTimeAsync(MATCH_BUDGET_MS);

    expect([(await slow).kind, (await after).kind]).toEqual(['tooSlow', 'matched']);
    expect(workers.started.map((worker) => worker.ended)).toEqual([true, false]);
  });

  it('fails the file a worker that failed was matching, telling why once, and matches the next in a new one', async () => {
    const workers = fakeWorkers();
    const logged: string[] = [];
    const matcher = new WorkerLineMatcher({ startWorker: workers.startWorker, log: (text) => void logged.push(text) });
    workers.hold(true);
    const failing = matcher.match(request('text'), new AbortController().signal);

    workers.started[0]!.emit('error', new Error('out of memory'));
    workers.hold(false);

    expect((await failing).kind).toBe('failed');
    expect((await matcher.match(request('speed'), new AbortController().signal)).kind).toBe('matched');
    expect(workers.started).toHaveLength(2);
    workers.hold(true);
    const failingAgain = matcher.match(request('text'), new AbortController().signal);
    workers.started[1]!.emit('error', new Error('out of memory'));
    await failingAgain;
    expect(logged).toEqual([expect.stringContaining('out of memory')]);
  });

  it('stops at once a real worker thread stuck on a pattern that backtracks without end', async () => {
    let worker: Worker | null = null;
    const matcher = new WorkerLineMatcher({ startWorker: () => (worker = startPatternWorker()) });
    const search = new AbortController();

    const matching = matcher.match(request(`${'a'.repeat(64)}b`, '(a+)+$'), search.signal);
    await once(worker!, 'message');
    search.abort();

    expect((await matching).kind).toBe('stopped');
    await once(worker!, 'exit');
  });
});
