import type { FromWatcherHost, ToWatcherHost } from './host/watcherHostProtocol';
import type { NativeEventsListener, NativeIgnore, NativeSubscription, NativeWatcher } from './NativeWatcher';

/** The watcher process as the main process sees it (an Electron utility process: `startWatcherProcess`). */
export interface WatcherProcess {
  post(message: ToWatcherHost): void;
  onMessage(listener: (message: FromWatcherHost) => void): void;
  /** It ended: crashed, killed, or its native code failed. */
  onExit(listener: () => void): void;
  kill(): void;
}

export const WATCHER_PROCESS_ENDED = 'The watcher process ended';

interface PendingSubscribe {
  resolve: () => void;
  reject: (error: Error) => void;
}

/**
 * The `NativeWatcher` the main process uses: the native watch runs in the watcher process, started when something is
 * first watched and stopped once nothing is. When it ends unexpectedly, each subscription hears an error, and its tree
 * watch subscribes again (`NativeTreeWatch`), which starts a new watcher process.
 */
export class UtilityNativeWatcher implements NativeWatcher {
  private process: WatcherProcess | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingSubscribe>();
  private readonly listeners = new Map<number, NativeEventsListener>();

  constructor(
    private readonly startProcess: () => WatcherProcess,
    /** Writes a line to the app's log (`appLog`). */
    private readonly log: (text: string) => void,
  ) {}

  subscribe(root: string, onEvents: NativeEventsListener, ignore: NativeIgnore): Promise<NativeSubscription> {
    const id = this.nextId++;
    const watcherProcess = this.running();
    this.listeners.set(id, onEvents);
    return new Promise<NativeSubscription>((resolve, reject) => {
      this.pending.set(id, {
        resolve: () => resolve({ unsubscribe: () => Promise.resolve(this.unsubscribe(id)) }),
        reject: (error) => {
          this.listeners.delete(id);
          this.stopWhenIdle();
          reject(error);
        },
      });
      watcherProcess.post({ kind: 'subscribe', id, root, ignore });
    });
  }

  private unsubscribe(id: number): void {
    if (!this.listeners.delete(id)) return;
    this.process?.post({ kind: 'unsubscribe', id });
    this.stopWhenIdle();
  }

  private running(): WatcherProcess {
    if (this.process) return this.process;
    const watcherProcess = this.startProcess();
    watcherProcess.onMessage((message) => {
      if (this.process === watcherProcess) this.receive(message);
    });
    watcherProcess.onExit(() => {
      if (this.process === watcherProcess) this.ended();
    });
    this.process = watcherProcess;
    return watcherProcess;
  }

  private receive(message: FromWatcherHost): void {
    if (message.kind === 'events') {
      this.listeners.get(message.id)?.(message.problem, message.events);
      return;
    }
    const pending = this.pending.get(message.id);
    this.pending.delete(message.id);
    if (message.kind === 'subscribed') pending?.resolve();
    else pending?.reject(new Error(message.message));
  }

  /** Every subscription stopped with the process: those starting fail, those running hear that they stopped. */
  private ended(): void {
    this.log(`${WATCHER_PROCESS_ENDED} unexpectedly; its workspaces subscribe again.`);
    this.process = null;
    const pending = [...this.pending.values()];
    const listeners = [...this.listeners.values()];
    this.pending.clear();
    this.listeners.clear();
    for (const subscribe of pending) subscribe.reject(new Error(WATCHER_PROCESS_ENDED));
    for (const listener of listeners) listener({ stopped: true, message: WATCHER_PROCESS_ENDED }, []);
  }

  private stopWhenIdle(): void {
    if (this.listeners.size > 0 || this.pending.size > 0 || !this.process) return;
    const watcherProcess = this.process;
    this.process = null;
    watcherProcess.kill();
  }
}
