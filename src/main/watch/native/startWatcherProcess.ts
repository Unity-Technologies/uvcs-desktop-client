import { join } from 'node:path';
import { utilityProcess } from 'electron';
import type { FromWatcherHost } from './host/watcherHostProtocol';
import type { WatcherProcess } from './UtilityNativeWatcher';

/** Starts the watcher process (`watcherProcess`, built beside the main process's code) on the native binary at `bindingPath`. */
export function startWatcherProcess(bindingPath: string): WatcherProcess {
  const child = utilityProcess.fork(join(__dirname, 'watcherProcess.js'), [bindingPath], { serviceName: 'Workspace watcher' });
  return {
    post: (message) => child.postMessage(message),
    onMessage: (listener) => void child.on('message', (message: FromWatcherHost) => listener(message)),
    onExit: (listener) => void child.on('exit', () => listener()),
    kill: () => void child.kill(),
  };
}
