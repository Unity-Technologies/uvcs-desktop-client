import { join } from 'node:path';
import { utilityProcess } from 'electron';
import type { FromWatcherHost } from './host/watcherHostProtocol';
import type { WatcherProcess } from './UtilityNativeWatcher';

/**
 * Starts the watcher process (`watcherProcess`, built beside the main process's code) on the native binary at
 * `bindingPath`, and logs its process id: the OS shows it only as one of the app's `node.mojom.NodeService` utility
 * processes, its `serviceName` appearing in Electron's own metrics alone.
 */
export function startWatcherProcess(bindingPath: string, log: (text: string) => void): WatcherProcess {
  const child = utilityProcess.fork(join(__dirname, 'watcherProcess.js'), [bindingPath], { serviceName: 'Workspace watcher' });
  child.once('spawn', () => log(`The workspace watcher started: process ${child.pid}, the app's node.mojom.NodeService utility process.`));
  return {
    post: (message) => child.postMessage(message),
    onMessage: (listener) => void child.on('message', (message: FromWatcherHost) => listener(message)),
    onExit: (listener) => void child.on('exit', () => listener()),
    kill: () => void child.kill(),
  };
}
