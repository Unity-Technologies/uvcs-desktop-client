import type { WatchCoverage } from '@shared/api/workspaces';
import type { CreateTreeWatch, TreeChange, TreeWatchOptions } from '../TreeWatch';

/**
 * A `CreateTreeWatch` whose watch reports what the test says, as any platform's would: `item('src/a.ts')`. It starts
 * with the coverage given, and counts how often it was asked to follow the ignore rules.
 */
export function fakeTreeWatch({ coverage = 'full' as WatchCoverage, mayHaveMissedEdits = false } = {}) {
  let options: TreeWatchOptions | undefined;
  let closed = false;
  let rulesFollowed = 0;

  const create: CreateTreeWatch = (given) => {
    options = given;
    return {
      start: () => Promise.resolve({ coverage, mayHaveMissedEdits }),
      followIgnoreRules: () => void rulesFollowed++,
      close: () => void (closed = true),
    };
  };

  const listener = () => {
    if (!options) throw new Error('No tree watch was created');
    return options.listener;
  };
  const changed = (change: TreeChange): void => listener().changed(change);

  return {
    create,
    /** The item at a `/`-separated path changed: its contents, or with `listingChanged` whether it's there. */
    item: (path: string, listingChanged = false): void => changed({ kind: 'item', path, listingChanged }),
    /** The platform lost track of what changed. */
    lost: (): void => changed({ kind: 'lost' }),
    /** Part of the tree went unwatched. */
    break: (): void => listener().broken(),
    /** The rules the watcher gives the tree watch, as they are now. */
    ignoreRules: () => options?.ignoreRules(),
    closed: (): boolean => closed,
    rulesFollowed: (): number => rulesFollowed,
  };
}
