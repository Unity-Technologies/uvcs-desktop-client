import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_IGNORE_RULES, parseIgnoreRules, type IgnoreRules } from '../ignoreRules';
import { fakeNativeWatcher } from '../testing/fakeNativeWatcher';
import type { TreeChange, TreeWatch } from '../TreeWatch';
import { MAX_RESTARTS, NativeTreeWatch, RESTART_DELAY_MS, RESTART_WINDOW_MS } from './NativeTreeWatch';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const given = join('/', 'work', 'game');
const real = join('/', 'private', 'work', 'game');

/** Paths are built with this machine's separators (`join`), so the watch runs as this machine's platform. */
function setUp({ rules = NO_IGNORE_RULES, platform = process.platform } = {}) {
  const native = fakeNativeWatcher();
  const changes: TreeChange[] = [];
  let broken = 0;
  let ignoreRules: IgnoreRules = rules;
  const fallback = { started: false, closed: false };
  const logged: string[] = [];
  const fallbackWatch: TreeWatch = {
    start: () => Promise.resolve(void (fallback.started = true)).then(() => ({ coverage: 'partial' as const, mayHaveMissedEdits: false })),
    followIgnoreRules: () => {},
    close: () => void (fallback.closed = true),
  };
  const tree = new NativeTreeWatch(
    { root: given, ignoreRules: () => ignoreRules, listener: { changed: (change) => changes.push(change), broken: () => broken++ } },
    platform,
    native.watcher,
    { realPath: (path) => (path === given ? real : path), now: () => Date.now(), createFallback: () => fallbackWatch, log: (text) => logged.push(text) },
  );
  return {
    tree,
    native,
    changes,
    fallback,
    timesBroken: () => broken,
    logged,
    setRules: (next: IgnoreRules) => void (ignoreRules = next),
    at: (path: string) => join(real, ...path.split('/')),
  };
}

describe('NativeTreeWatch', () => {
  it('watches the whole tree in one native subscription, on the folder as the platform names it', async () => {
    const { tree, native } = setUp();

    expect(await tree.start()).toEqual({ coverage: 'full', mayHaveMissedEdits: false });
    expect(native.active().map((subscription) => subscription.root)).toEqual([real]);
  });

  it('reports what changed by workspace-relative path', async () => {
    const { tree, native, changes, at } = setUp();
    await tree.start();

    native.emit({ type: 'update', path: at('src/a.ts') }, { type: 'create', path: at('src/b.ts') }, { type: 'delete', path: at('old.txt') });
    expect(changes).toEqual([
      { kind: 'item', path: 'src/a.ts', listingChanged: false },
      { kind: 'item', path: 'src/b.ts', listingChanged: true },
      { kind: 'item', path: 'old.txt', listingChanged: true },
    ]);
  });

  it("leaves out ignore.conf's folders natively, and follows its rules as they change without a gap", async () => {
    const { tree, native, setRules, changes, at } = setUp({ rules: parseIgnoreRules('Library\n/Build\n') });
    await tree.start();
    expect(native.active()[0].ignore.paths).toEqual([at('Build')]);
    expect(native.active()[0].ignore.globs).toHaveLength(1);

    setRules(parseIgnoreRules('Temp\n'));
    tree.followIgnoreRules();
    await vi.advanceTimersByTimeAsync(0);
    expect(native.subscriptions()).toHaveLength(2);
    expect(native.active()).toHaveLength(1);
    expect(native.active()[0].ignore.paths).toEqual([]);
    expect(changes).toEqual([]);
  });

  it('after losing events, reports that anything may have changed, and subscribes again once the burst is over', async () => {
    const { tree, native, changes, at } = setUp();
    await tree.start();

    native.fail();
    expect(changes).toEqual([{ kind: 'lost' }]);
    expect(native.active()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(RESTART_DELAY_MS);
    expect(native.active()).toHaveLength(1);
    expect(changes).toEqual([{ kind: 'lost' }, { kind: 'lost' }]);
    native.emit({ type: 'update', path: at('a.txt') });
    expect(changes.at(-1)).toEqual({ kind: 'item', path: 'a.txt', listingChanged: false });
  });

  it('after losing events while it still watches (an FSEvents re-scan), refreshes everything and keeps its subscription', async () => {
    const { tree, native, changes } = setUp();
    await tree.start();
    const subscription = native.active()[0];

    native.lose();
    await vi.advanceTimersByTimeAsync(RESTART_DELAY_MS * 2);
    expect(changes).toEqual([{ kind: 'lost' }]);
    expect(native.active()).toEqual([subscription]);
    expect(native.subscriptions()).toHaveLength(1);
  });

  it('never runs out of restarts on bursts that leave it watching', async () => {
    const { tree, native, timesBroken } = setUp();
    await tree.start();

    for (let burst = 0; burst < MAX_RESTARTS * 3; burst++) native.lose();
    expect(timesBroken()).toBe(0);
    expect(native.active()).toHaveLength(1);
  });

  it('keeps trying while a restart fails, reporting the loss once, then stops for good once it failed too often, and says so once', async () => {
    const { tree, native, timesBroken, changes, logged } = setUp();
    await tree.start();
    native.refuse();

    native.fail();
    await vi.advanceTimersByTimeAsync(RESTART_DELAY_MS * (MAX_RESTARTS + 2));
    expect(timesBroken()).toBe(1);
    expect(native.active()).toHaveLength(0);
    expect(changes).toEqual([{ kind: 'lost' }]);
    expect(logged).toEqual([expect.stringContaining('watching it again'), expect.stringContaining(`stopped ${MAX_RESTARTS} times in 10 minutes`)]);
  });

  it('restarts as often as needed when the failures are far apart', async () => {
    const { tree, native, timesBroken } = setUp();
    await tree.start();

    for (let failure = 0; failure < MAX_RESTARTS * 2; failure++) {
      native.fail();
      await vi.advanceTimersByTimeAsync(RESTART_WINDOW_MS / MAX_RESTARTS);
    }
    expect(timesBroken()).toBe(0);
    expect(native.active()).toHaveLength(1);
  });

  it('stops for good when the workspace folder itself goes away, without blaming restarts it recovered from', async () => {
    const { tree, native, timesBroken, logged } = setUp();
    await tree.start();
    for (let failure = 0; failure < MAX_RESTARTS; failure++) {
      native.fail();
      await vi.advanceTimersByTimeAsync(RESTART_DELAY_MS);
    }
    logged.length = 0;

    native.emit({ type: 'delete', path: real });
    expect(timesBroken()).toBe(1);
    expect(native.active()).toHaveLength(0);
    expect(logged).toEqual([]);
  });

  it('falls back to a partial watch where the native watch cannot start, and says why in the log', async () => {
    const { tree, native, fallback, logged } = setUp();
    native.refuse();

    expect((await tree.start()).coverage).toBe('partial');
    expect(fallback.started).toBe(true);
    expect(logged).toEqual([expect.stringContaining(`Could not watch ${real}`)]);
    tree.close();
    expect(fallback.closed).toBe(true);
  });

  it('reports nothing once closed, lets its subscription go, and never subscribes again', async () => {
    const { tree, native, changes, at } = setUp();
    await tree.start();

    native.fail();
    tree.close();
    native.emit({ type: 'update', path: at('a.txt') });
    await vi.advanceTimersByTimeAsync(RESTART_DELAY_MS * 2);
    expect(changes).toEqual([{ kind: 'lost' }]);
    expect(native.active()).toHaveLength(0);
    expect(native.subscriptions()).toHaveLength(1);
  });

  it("ignores an error from a subscription it already replaced for new rules", async () => {
    const { tree, native, changes } = setUp();
    await tree.start();
    const first = native.active()[0];

    tree.followIgnoreRules();
    await vi.advanceTimersByTimeAsync(0);
    first.onEvents({ stopped: true, message: 'stopped' }, []);
    expect(changes).toEqual([]);
    expect(native.active()).toHaveLength(1);
  });
});
