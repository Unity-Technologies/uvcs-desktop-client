import { describe, expect, it } from 'vitest';
import type { FromWatcherHost, ToWatcherHost } from './host/watcherHostProtocol';
import type { NativeEvent } from './NativeWatcher';
import { UtilityNativeWatcher, WATCHER_PROCESS_ENDED, type WatcherProcess } from './UtilityNativeWatcher';

const NO_IGNORE = { paths: [], globs: [] };

/** Watcher processes the test plays: it reads what each was posted and answers as the host would. */
function fakeProcesses() {
  const started: { posted: ToWatcherHost[]; answer: (message: FromWatcherHost) => void; end: () => void; killed: boolean }[] = [];
  const start = (): WatcherProcess => {
    let onMessage: (message: FromWatcherHost) => void = () => {};
    let onExit: () => void = () => {};
    const process = { posted: [] as ToWatcherHost[], answer: (message: FromWatcherHost) => onMessage(message), end: () => onExit(), killed: false };
    started.push(process);
    return {
      post: (message) => process.posted.push(message),
      onMessage: (listener) => void (onMessage = listener),
      onExit: (listener) => void (onExit = listener),
      kill: () => void (process.killed = true),
    };
  };
  return { start, started };
}

function batchesOf() {
  const batches: { error: string | null; events: readonly NativeEvent[] }[] = [];
  return { batches, listener: (error: Error | null, events: readonly NativeEvent[]) => batches.push({ error: error?.message ?? null, events }) };
}

describe('UtilityNativeWatcher', () => {
  it('starts the watcher process for the first subscription, and hands each subscription its own batches', async () => {
    const { start, started } = fakeProcesses();
    const watcher = new UtilityNativeWatcher(start);
    const first = batchesOf();
    const second = batchesOf();

    const subscribing = [watcher.subscribe('/a', first.listener, NO_IGNORE), watcher.subscribe('/b', second.listener, NO_IGNORE)];
    expect(started).toHaveLength(1);
    expect(started[0].posted).toEqual([
      { kind: 'subscribe', id: 1, root: '/a', ignore: NO_IGNORE },
      { kind: 'subscribe', id: 2, root: '/b', ignore: NO_IGNORE },
    ]);
    started[0].answer({ kind: 'subscribed', id: 1 });
    started[0].answer({ kind: 'subscribed', id: 2 });
    await Promise.all(subscribing);

    started[0].answer({ kind: 'events', id: 2, error: null, events: [{ type: 'update', path: '/b/x' }] });
    expect(first.batches).toEqual([]);
    expect(second.batches).toEqual([{ error: null, events: [{ type: 'update', path: '/b/x' }] }]);
  });

  it('rejects a subscription the host refused, and stops the process once nothing is watched', async () => {
    const { start, started } = fakeProcesses();
    const watcher = new UtilityNativeWatcher(start);

    const subscribing = watcher.subscribe('/gone', () => {}, NO_IGNORE);
    started[0].answer({ kind: 'refused', id: 1, message: 'Could not watch /gone' });
    await expect(subscribing).rejects.toThrow('Could not watch /gone');
    expect(started[0].killed).toBe(true);
  });

  it('stops the process once the last subscription goes, and starts a new one for the next', async () => {
    const { start, started } = fakeProcesses();
    const watcher = new UtilityNativeWatcher(start);

    const subscribing = watcher.subscribe('/a', () => {}, NO_IGNORE);
    started[0].answer({ kind: 'subscribed', id: 1 });
    await (await subscribing).unsubscribe();
    expect(started[0].posted.at(-1)).toEqual({ kind: 'unsubscribe', id: 1 });
    expect(started[0].killed).toBe(true);

    void watcher.subscribe('/a', () => {}, NO_IGNORE);
    expect(started).toHaveLength(2);
  });

  it('when the process ends, fails the subscriptions starting and tells the running ones they stopped', async () => {
    const { start, started } = fakeProcesses();
    const watcher = new UtilityNativeWatcher(start);
    const running = batchesOf();

    const runningSubscribe = watcher.subscribe('/a', running.listener, NO_IGNORE);
    started[0].answer({ kind: 'subscribed', id: 1 });
    await runningSubscribe;
    const starting = watcher.subscribe('/b', () => {}, NO_IGNORE);

    started[0].end();
    await expect(starting).rejects.toThrow(WATCHER_PROCESS_ENDED);
    expect(running.batches).toEqual([{ error: WATCHER_PROCESS_ENDED, events: [] }]);

    started[0].answer({ kind: 'events', id: 1, error: null, events: [{ type: 'update', path: '/a/x' }] });
    expect(running.batches).toHaveLength(1);
  });
});
