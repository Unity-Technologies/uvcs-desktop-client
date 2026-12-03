import { describe, expect, it, vi } from 'vitest';
import type { ApiMethod } from './apiMethods';
import { callKey, EARLY_ANSWER_MS, EarlyCalls, type EarlyCallWatch } from './EarlyCalls';

/**
 * Early calls over `methods`, with the drops they schedule kept to run by hand, and what they tell their watch: each
 * call as it is about to run, then its answer, by the call's key.
 */
function earlyCalls(methods: Record<string, ApiMethod>) {
  const drops: { drop: () => void; ms: number }[] = [];
  const told: string[] = [];
  const answers = new Map<string, Promise<unknown>>();
  const watch: EarlyCallWatch = {
    starting: ({ key, method, args }) => {
      told.push(`starting ${method} ${JSON.stringify(args)}`);
      return (answer) => void answers.set(key, answer);
    },
    taken: (key) => void told.push(`taken ${key}`),
    expired: (key) => void told.push(`expired ${key}`),
  };
  const early = new EarlyCalls(new Map(Object.entries(methods)), { schedule: (drop, ms) => void drops.push({ drop, ms }), watch });
  return { early, drops, told, answers };
}

describe('EarlyCalls', () => {
  it("answers the page's first call with the same arguments from the call made early, without calling again", async () => {
    const info = vi.fn(async (path: unknown) => ({ path }));
    const { early } = earlyCalls({ 'workspaces.info': info });

    early.start('workspaces.info', ['/wk']);

    expect(await early.take('workspaces.info', ['/wk'])).toEqual({ path: '/wk' });
    expect(early.take('workspaces.info', ['/wk'])).toBeUndefined();
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('answers nothing for other arguments or another method', () => {
    const { early } = earlyCalls({ 'workspaces.info': async () => ({}), 'workspaces.list': async () => [] });

    early.start('workspaces.info', ['/wk']);

    expect(early.take('workspaces.info', ['/other'])).toBeUndefined();
    expect(early.take('workspaces.list', [])).toBeUndefined();
  });

  it('matches arguments whatever order their objects hold their keys in, as they cross IPC', async () => {
    const { early } = earlyCalls({ 'pendingChanges.list': async () => 'changes' });

    early.start('pendingChanges.list', ['/wk', { private: true, ignored: false }]);

    expect(await early.take('pendingChanges.list', ['/wk', { ignored: false, private: true }])).toBe('changes');
  });

  it('hands a failure to the call that takes it, as if that call had failed, and leaves none unhandled meanwhile', async () => {
    const { early } = earlyCalls({
      'system.cmVersion': async () => {
        throw new Error('cm not found');
      },
    });

    early.start('system.cmVersion', []);
    await new Promise((resolve) => setImmediate(resolve));

    await expect(early.take('system.cmVersion', [])).rejects.toThrow('cm not found');
  });

  it('drops an answer nobody took in time once the window that would take it opened, so a later call reads afresh', () => {
    const { early, drops } = earlyCalls({ 'workspaces.list': async () => [], 'system.cmVersion': async () => '11.0' });

    early.start('workspaces.list', []);
    // Started as the app loads: the time to take it runs from when the window opens.
    expect(drops).toEqual([]);
    early.expireUntaken();
    early.start('system.cmVersion', []);
    expect(drops.map(({ ms }) => ms)).toEqual([EARLY_ANSWER_MS, EARLY_ANSWER_MS]);
    drops.forEach(({ drop }) => drop());

    expect(early.take('workspaces.list', [])).toBeUndefined();
    expect(early.take('system.cmVersion', [])).toBeUndefined();
  });

  it('drops every answer once another cm runs, as each was read from the one before (an update screen left within seconds)', () => {
    const { early } = earlyCalls({ 'workspaces.list': async () => [], 'system.cmVersion': async () => '11.0' });
    early.start('workspaces.list', []);
    early.start('system.cmVersion', []);

    early.dropAll();

    expect(early.take('workspaces.list', [])).toBeUndefined();
    expect(early.take('system.cmVersion', [])).toBeUndefined();
  });

  it('tells its watch each call before it runs, then its answer, and by its key the page taking one and one expiring untaken', async () => {
    const { early, drops, told, answers } = earlyCalls({
      'workspaces.info': async (path) => {
        // The watch heard of the call before it ran: what it times includes starting `cm`.
        told.push(`ran ${String(path)}`);
        return { path };
      },
    });
    early.start('workspaces.info', ['/last']);
    early.start('workspaces.info', ['/named']);

    await early.take('workspaces.info', ['/named']);
    early.expireUntaken();
    drops.forEach(({ drop }) => drop());

    const last = callKey('workspaces.info', ['/last']);
    const named = callKey('workspaces.info', ['/named']);
    expect(told).toEqual(['starting workspaces.info ["/last"]', 'ran /last', 'starting workspaces.info ["/named"]', 'ran /named', `taken ${named}`, `expired ${last}`]);
    expect(await answers.get(last)).toEqual({ path: '/last' });
  });

  it("refuses a method the API doesn't have", () => {
    const { early } = earlyCalls({});

    expect(() => early.start('workspaces.nothing', [])).toThrow('Unknown API method workspaces.nothing');
  });
});

describe('callKey', () => {
  it('tells calls apart by method and by every argument, nested objects included', () => {
    expect(callKey('a.b', [{ x: { p: 1, q: 2 } }])).toBe(callKey('a.b', [{ x: { q: 2, p: 1 } }]));
    expect(callKey('a.b', ['/wk'])).not.toBe(callKey('a.c', ['/wk']));
    expect(callKey('a.b', [['x', 'y']])).not.toBe(callKey('a.b', [['y', 'x']]));
  });
});
