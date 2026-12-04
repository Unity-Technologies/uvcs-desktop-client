import type { TreeChange } from '../TreeWatch';
import type { NativeEvent } from './NativeWatcher';

/**
 * What a native event under `root` (the absolute path subscribed to, with the platform's separators) means for the
 * tree: a change of a workspace-relative item; `rootGone` when the workspace folder itself went away; null for what
 * isn't under the root.
 *
 * On Windows, an item can be reported by its 8.3 short name (`PROGRA~1`) when a program used it: telling which folder
 * that is would mean asking the disk for the long name, which briefly opens every folder on the path and keeps other
 * programs from renaming them (libuv's watcher does that, and was dropped for it). Such a change is `lost` instead:
 * everything refreshes, nothing is opened.
 */
export function treeChangeOf(event: NativeEvent, root: string, platform: NodeJS.Platform): TreeChange | 'rootGone' | null {
  if (event.path === root) return event.type === 'delete' ? 'rootGone' : null;
  const separator = platform === 'win32' ? '\\' : '/';
  const prefix = root.endsWith(separator) ? root : root + separator;
  if (!event.path.startsWith(prefix)) return null;
  // Parcel joins the root and the name with a separator, doubling it after a root that ends in one (`D:\\src`).
  const path = event.path.slice(prefix.length).split(separator).filter((segment) => segment !== '').join('/');
  if (path === '') return null;
  if (platform === 'win32' && mayBeShortName(path)) return { kind: 'lost' };
  return { kind: 'item', path, listingChanged: event.type !== 'update' };
}

/** A segment like `PROGRA~1` or `MYDOCU~2.TXT`: a tilde then digits, the shape Windows gives 8.3 short names. */
function mayBeShortName(path: string): boolean {
  return path.split('/').some((segment) => /~\d+(\.|$)/.test(segment));
}
