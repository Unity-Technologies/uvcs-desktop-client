import { describe, expect, it } from 'vitest';
import { FolderTreeWatch } from './FolderTreeWatch';
import { NO_IGNORE_RULES } from './ignoreRules';
import { NativeTreeWatch } from './native/NativeTreeWatch';
import { fakeNativeWatcher } from './testing/fakeNativeWatcher';
import { treeWatchOf } from './treeWatchOf';

const options = { root: '/work/game', ignoreRules: () => NO_IGNORE_RULES, listener: { changed: () => {}, broken: () => {} } };

describe('treeWatchOf', () => {
  it('watches the tree with one native watch on Windows and macOS, and folder by folder on Linux', () => {
    const native = fakeNativeWatcher().watcher;
    expect(treeWatchOf('win32', native, () => {})(options)).toBeInstanceOf(NativeTreeWatch);
    expect(treeWatchOf('darwin', native, () => {})(options)).toBeInstanceOf(NativeTreeWatch);
    expect(treeWatchOf('linux', native, () => {})(options)).toBeInstanceOf(FolderTreeWatch);
  });
});
