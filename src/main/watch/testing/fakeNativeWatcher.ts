import type { NativeEvent, NativeEventsListener, NativeIgnore, NativeWatcher } from '../native/NativeWatcher';

interface FakeSubscription {
  root: string;
  ignore: NativeIgnore;
  onEvents: NativeEventsListener;
  active: boolean;
}

/**
 * A `NativeWatcher` whose subscriptions report what the test says, as Parcel's would: `emit({ type: 'create', path })`
 * reaches the subscriptions active now. `refuse()` makes the next subscribes reject, as for a folder that can't be
 * watched.
 */
export function fakeNativeWatcher() {
  const subscriptions: FakeSubscription[] = [];
  let refusing = false;

  const watcher: NativeWatcher = {
    subscribe: (root, onEvents, ignore) => {
      if (refusing) return Promise.reject(new Error(`Could not watch ${root}`));
      const subscription: FakeSubscription = { root, ignore, onEvents, active: true };
      subscriptions.push(subscription);
      return Promise.resolve({ unsubscribe: () => Promise.resolve(void (subscription.active = false)) });
    },
  };

  const active = (): FakeSubscription[] => subscriptions.filter((subscription) => subscription.active);

  return {
    watcher,
    /** Every subscription ever made, in order. */
    subscriptions: (): readonly FakeSubscription[] => subscriptions,
    active,
    /** The active subscriptions report these changes. */
    emit: (...events: NativeEvent[]): void => active().forEach((subscription) => subscription.onEvents(null, events)),
    /** The active subscriptions report an error, as an overflow or the watcher process ending would. */
    fail: (message = 'Buffer overflow. Some events may have been lost.'): void =>
      active().forEach((subscription) => subscription.onEvents(new Error(message), [])),
    /** Whether subscribing fails from now on. */
    refuse: (refuse = true): void => void (refusing = refuse),
  };
}
