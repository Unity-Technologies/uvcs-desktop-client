import type { NativeIgnore, NativeSubscription, NativeWatcher } from '../NativeWatcher';
import type { FromWatcherHost, ToWatcherHost } from './watcherHostProtocol';

/**
 * What the watcher process (`watcherProcess`) does with the main process's messages: subscribes the native watcher
 * and posts back each subscription's batches, under the id the main process gave it.
 */
export class WatcherHost {
  private readonly subscriptions = new Map<number, Promise<NativeSubscription | null>>();

  constructor(
    private readonly watcher: NativeWatcher,
    private readonly post: (message: FromWatcherHost) => void,
  ) {}

  receive(message: ToWatcherHost): void {
    if (message.kind === 'subscribe') this.subscribe(message.id, message.root, message.ignore);
    else void this.unsubscribe(message.id);
  }

  private subscribe(id: number, root: string, ignore: NativeIgnore): void {
    const subscribed = this.watcher
      .subscribe(root, (error, events) => this.post({ kind: 'events', id, error: error ? error.message : null, events: [...events] }), ignore)
      .then(
        (subscription) => {
          this.post({ kind: 'subscribed', id });
          return subscription;
        },
        (error: unknown) => {
          this.subscriptions.delete(id);
          this.post({ kind: 'refused', id, message: error instanceof Error ? error.message : String(error) });
          return null;
        },
      );
    this.subscriptions.set(id, subscribed);
  }

  /** Once its subscribe settled: an unsubscribe can arrive while the native watch is still starting. */
  private async unsubscribe(id: number): Promise<void> {
    const subscribed = this.subscriptions.get(id);
    this.subscriptions.delete(id);
    const subscription = await subscribed;
    // A watch the platform already stopped (a Windows overflow) may refuse to be let go: it's gone either way.
    await subscription?.unsubscribe().catch(() => {});
  }
}
