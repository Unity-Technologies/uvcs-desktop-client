import { FolderTreeWatch } from './FolderTreeWatch';
import { NodeRecursiveTreeWatch } from './NodeRecursiveTreeWatch';
import type { CreateTreeWatch } from './TreeWatch';

/** The one place that knows how each platform watches a workspace's tree (`TreeWatch`). */
export function treeWatchOf(platform: NodeJS.Platform): CreateTreeWatch {
  if (platform === 'darwin' || platform === 'win32') return (options) => new NodeRecursiveTreeWatch(options);
  return (options) => new FolderTreeWatch(options);
}
