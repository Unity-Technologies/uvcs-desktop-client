import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NO_IGNORE_RULES } from './ignoreRules';
import { NodeRecursiveTreeWatch } from './NodeRecursiveTreeWatch';
import { fakeFolderWatches } from './testing/fakeFolderWatches';
import type { TreeChange } from './TreeWatch';

const root = join('/', 'work', 'game');

function setUp(unwatchable: { path: string; recursive?: boolean }[] = []) {
  const watches = fakeFolderWatches(unwatchable);
  const changes: TreeChange[] = [];
  let broken = 0;
  const tree = new NodeRecursiveTreeWatch(
    { root, ignoreRules: () => NO_IGNORE_RULES, listener: { changed: (change) => changes.push(change), broken: () => broken++ } },
    watches.watch,
  );
  return { tree, watches, changes, timesBroken: () => broken };
}

describe('NodeRecursiveTreeWatch', () => {
  it('watches the whole tree with one recursive watch, reporting items by their `/`-separated workspace path', async () => {
    const { tree, watches, changes } = setUp();

    expect(await tree.start()).toEqual({ coverage: 'full', mayHaveMissedEdits: false });
    expect(watches.watched()).toEqual(new Map([[root, true]]));
    watches.emit(root, 'change', join('src', 'a.ts'));
    watches.emit(root, 'rename', 'README.md');
    watches.emit(root, 'change', null);
    expect(changes).toEqual([
      { kind: 'item', path: 'src/a.ts', listingChanged: false },
      { kind: 'item', path: 'README.md', listingChanged: true },
      { kind: 'lost' },
    ]);
  });

  it('without recursion, still watches the root and .plastic for checkins and switches, and says the watch is partial', async () => {
    const { tree, watches, changes } = setUp([{ path: root, recursive: true }]);

    expect((await tree.start()).coverage).toBe('partial');
    expect(watches.watched()).toEqual(
      new Map([
        [root, false],
        [join(root, '.plastic'), false],
      ]),
    );
    watches.emit(join(root, '.plastic'), 'change', 'plastic.selector');
    expect(changes).toEqual([{ kind: 'item', path: '.plastic/plastic.selector', listingChanged: false }]);
  });

  it('tells when its watch broke, and lets it go', async () => {
    const { tree, watches, timesBroken } = setUp();
    await tree.start();

    watches.break(root);
    expect(timesBroken()).toBe(1);
    expect(watches.watched().size).toBe(0);
  });

  it('lets every watch go once closed', async () => {
    const { tree, watches } = setUp();
    await tree.start();

    tree.close();
    expect(watches.watched().size).toBe(0);
  });
});
