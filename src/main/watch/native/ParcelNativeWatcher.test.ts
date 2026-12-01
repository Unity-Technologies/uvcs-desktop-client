import { describe, expect, it } from 'vitest';
import type { NativeEvent } from './NativeWatcher';
import { parcelBackendOf, ParcelNativeWatcher, type ParcelBinding } from './ParcelNativeWatcher';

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
    const batches: { error: Error | null; events: readonly NativeEvent[] }[] = [];

    await new ParcelNativeWatcher(binding, 'win32').subscribe('C:\\game', (error, events) => batches.push({ error, events }), { paths: ['C:\\game\\Build'], globs: ['^Library$'] });
    expect(calls[0]).toMatchObject({ call: 'subscribe', dir: 'C:\\game', options: { backend: 'windows', ignorePaths: ['C:\\game\\Build'], ignoreGlobs: ['^Library$'] } });

    const fire = calls[0].onEvents as (error: Error | null, events: NativeEvent[] | undefined) => void;
    fire(null, [{ type: 'create', path: 'C:\\game\\a.cs' }]);
    fire(new Error('Buffer overflow. Some events may have been lost.'), undefined);
    expect(batches).toEqual([
      { error: null, events: [{ type: 'create', path: 'C:\\game\\a.cs' }] },
      { error: new Error('Buffer overflow. Some events may have been lost.'), events: [] },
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

  it("names the backend, never Parcel's default, which would pick Watchman where it's installed", () => {
    expect(parcelBackendOf('win32')).toBe('windows');
    expect(parcelBackendOf('darwin')).toBe('fs-events');
    expect(() => parcelBackendOf('linux')).toThrow();
  });
});
