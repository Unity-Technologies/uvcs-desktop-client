import { describe, expect, it } from 'vitest';
import { FolderTreeWatch } from './FolderTreeWatch';
import { NO_IGNORE_RULES } from './ignoreRules';
import { NodeRecursiveTreeWatch } from './NodeRecursiveTreeWatch';
import { treeWatchOf } from './treeWatchOf';

const options = { root: '/work/game', ignoreRules: () => NO_IGNORE_RULES, listener: { changed: () => {}, broken: () => {} } };

describe('treeWatchOf', () => {
  it('watches the tree in one native stream on macOS and Windows, and folder by folder on Linux', () => {
    expect(treeWatchOf('darwin')(options)).toBeInstanceOf(NodeRecursiveTreeWatch);
    expect(treeWatchOf('win32')(options)).toBeInstanceOf(NodeRecursiveTreeWatch);
    expect(treeWatchOf('linux')(options)).toBeInstanceOf(FolderTreeWatch);
  });
});
