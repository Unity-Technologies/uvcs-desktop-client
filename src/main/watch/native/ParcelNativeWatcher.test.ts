import { describe, expect, it } from 'vitest';
import type { NativeEvent, NativeProblem } from './NativeWatcher';
import { parcelBackendOf, ParcelNativeWatcher, parcelProblemOf, type ParcelBinding } from './ParcelNativeWatcher';

/** A binding that records its calls, and whose subscriptions the test fires. */
function fakeBinding() {
  const calls: { call: 'subscribe' | 'unsubscribe'; dir: string; onEvents: unknown; options: unknown }[] = [];
  const binding: ParcelBinding = {
    subscribe: (dir, onEvents, options) => Promise.resolve(void calls.push({ call: 'subscribe', dir, onEvents, options })),
    unsubscribe: (dir, onEvents, options) => Promise.resolve(void calls.push({ call: 'unsubscribe', dir, onEvents, options })),
  };
  return { binding, calls };
}

describe('ParcelNativeWatcher', () => {
  it("subscribes with the platform's own backend and the ignored folders, and reports the binding's batches", async () => {
    const { binding, calls } = fakeBinding();
    const batches: { problem: NativeProblem | null; events: readonly NativeEvent[] }[] = [];

    await new ParcelNativeWatcher(binding, 'win32').subscribe('C:\\game', (problem, events) => batches.push({ problem, events }), { paths: ['C:\\game\\Build'], globs: ['^Library$'] });
    expect(calls[0]).toMatchObject({ call: 'subscribe', dir: 'C:\\game', options: { backend: 'windows', ignorePaths: ['C:\\game\\Build'], ignoreGlobs: ['^Library$'] } });

    const fire = calls[0].onEvents as (error: Error | null, events: NativeEvent[] | undefined) => void;
    fire(null, [{ type: 'create', path: 'C:\\game\\a.cs' }]);
    fire(new Error('Buffer overflow. Some events may have been lost.'), undefined);
    expect(batches).toEqual([
      { problem: null, events: [{ type: 'create', path: 'C:\\game\\a.cs' }] },
      { problem: { stopped: true, message: 'Buffer overflow. Some events may have been lost.' }, events: [] },
    ]);
  });

  it('unsubscribes with the very callback and options it subscribed with, by which Parcel finds the subscription', async () => {
    const { binding, calls } = fakeBinding();

    const subscription = await new ParcelNativeWatcher(binding, 'darwin').subscribe('/game', () => {}, { paths: [], globs: [] });
    await subscription.unsubscribe();
    expect(calls[1].call).toBe('unsubscribe');
    expect(calls[1].onEvents).toBe(calls[0].onEvents);
    expect(calls[1].options).toBe(calls[0].options);
  });

  it('tells a watch that stopped (any Windows error) from one that lost events and still watches (an FSEvents re-scan)', () => {
    expect(parcelProblemOf('win32', new Error('Buffer overflow. Some events may have been lost.'))).toEqual({ stopped: true, message: 'Buffer overflow. Some events may have been lost.' });
    expect(parcelProblemOf('darwin', new Error('Events were dropped by the kernel. File system must be re-scanned.'))).toEqual({
      stopped: false,
      message: 'Events were dropped by the kernel. File system must be re-scanned.',
    });
  });

  it("names the backend, never Parcel's default, which would pick Watchman where it's installed", () => {
    expect(parcelBackendOf('win32')).toBe('windows');
    expect(parcelBackendOf('darwin')).toBe('fs-events');
    expect(() => parcelBackendOf('linux')).toThrow();
  });
});
