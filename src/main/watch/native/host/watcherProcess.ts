/**
 * The watcher process: an Electron utility process the main process starts when a Windows or macOS workspace is first
 * watched (`UtilityNativeWatcher`). It loads `@parcel/watcher`'s binding from the path given as its last argument and
 * runs `WatcherHost`. Apart, a crash in native code ends this process, which the main process notices and starts again,
 * never the app.
 */
import { ParcelNativeWatcher, type ParcelBinding } from '../ParcelNativeWatcher';
import type { ToWatcherHost } from './watcherHostProtocol';
import { WatcherHost } from './WatcherHost';

const bindingPath = process.argv.at(-1);
if (!bindingPath?.endsWith('.node')) throw new Error('The watcher process needs the path of the native watcher');

// A native module, at a path known at run time only (`parcelBindingPath`): never bundled.
const binding = require(bindingPath) as ParcelBinding;
const host = new WatcherHost(new ParcelNativeWatcher(binding, process.platform), (message) => process.parentPort.postMessage(message));
process.parentPort.on('message', (event: Electron.MessageEvent) => host.receive(event.data as ToWatcherHost));
