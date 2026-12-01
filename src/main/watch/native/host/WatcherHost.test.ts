import { describe, expect, it } from 'vitest';
import { fakeNativeWatcher } from '../../testing/fakeNativeWatcher';
import type { FromWatcherHost } from './watcherHostProtocol';
import { WatcherHost } from './WatcherHost';

const NO_IGNORE = { paths: [], globs: [] };

function setUp() {
  const native = fakeNativeWatcher();
  const posted: FromWatcherHost[] = [];
  const host = new WatcherHost(native.watcher, (message) => posted.push(message));
  /** Lets the host's pending promises settle. */
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  return { host, native, posted, settle };
}

describe('WatcherHost', () => {
  it("subscribes, says so, and posts the subscription's batches and problems under its id", async () => {
    const { host, native, posted, settle } = setUp();

    host.receive({ kind: 'subscribe', id: 7, root: '/game', ignore: { paths: ['/game/Build'], globs: [] } });
    await settle();
    native.emit({ type: 'create', path: '/game/a.cs' });
    native.lose('Too many events. File system must be re-scanned.');
    expect(native.active()[0]).toMatchObject({ root: '/game', ignore: { paths: ['/game/Build'], globs: [] } });
    expect(posted).toEqual([
      { kind: 'subscribed', id: 7 },
      { kind: 'events', id: 7, problem: null, events: [{ type: 'create', path: '/game/a.cs' }] },
      { kind: 'events', id: 7, problem: { stopped: false, message: 'Too many events. File system must be re-scanned.' }, events: [] },
    ]);
  });

  it('says why a subscription was refused', async () => {
    const { host, native, posted, settle } = setUp();
    native.refuse();

    host.receive({ kind: 'subscribe', id: 1, root: '/gone', ignore: NO_IGNORE });
    await settle();
    expect(posted).toEqual([{ kind: 'refused', id: 1, message: 'Could not watch /gone' }]);
  });

  it('lets a subscription go, even one asked to go before it finished starting', async () => {
    const { host, native, settle } = setUp();

    host.receive({ kind: 'subscribe', id: 1, root: '/game', ignore: NO_IGNORE });
    host.receive({ kind: 'unsubscribe', id: 1 });
    await settle();
    expect(native.active()).toEqual([]);
  });
});
