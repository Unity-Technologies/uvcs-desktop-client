import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NO_IGNORE_RULES } from './ignoreRules';
import { ShallowTreeWatch } from './ShallowTreeWatch';
import { fakeFolderWatches } from './testing/fakeFolderWatches';
import type { TreeChange } from './TreeWatch';

const root = join('/', 'work', 'game');

function setUp(unwatchable: { path: string }[] = []) {
  const watches = fakeFolderWatches(unwatchable);
  const changes: TreeChange[] = [];
  let broken = 0;
  const tree = new ShallowTreeWatch({ root, ignoreRules: () => NO_IGNORE_RULES, listener: { changed: (change) => changes.push(change), broken: () => broken++ } }, watches.watch);
  return { tree, watches, changes, timesBroken: () => broken };
}

describe('ShallowTreeWatch', () => {
  it('watches only the top folder and .plastic, without recursion, for checkins, switches and edits at the top: partial', async () => {
    const { tree, watches, changes } = setUp();

    expect(await tree.start()).toEqual({ coverage: 'partial', mayHaveMissedEdits: false });
    expect(watches.watched()).toEqual(
      new Map([
        [root, false],
        [join(root, '.plastic'), false],
      ]),
    );
    watches.emit(join(root, '.plastic'), 'change', 'plastic.selector');
    watches.emit(root, 'rename', 'README.md');
    watches.emit(root, 'change', null);
    expect(changes).toEqual([
      { kind: 'item', path: '.plastic/plastic.selector', listingChanged: false },
      { kind: 'item', path: 'README.md', listingChanged: true },
      { kind: 'lost' },
    ]);
  });

  it('watches what it can when a folder cannot be watched', async () => {
    const { tree, watches } = setUp([{ path: root }]);

    expect((await tree.start()).coverage).toBe('partial');
    expect([...watches.watched().keys()]).toEqual([join(root, '.plastic')]);
  });

  it('tells when a watch broke, and lets every watch go once closed', async () => {
    const { tree, watches, timesBroken } = setUp();
    await tree.start();

    watches.break(root);
    expect(timesBroken()).toBe(1);
    tree.close();
    expect(watches.watched().size).toBe(0);
  });
});
