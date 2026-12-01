import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WatchCoverage } from '@shared/api/workspaces';
import type { WorkspaceChange } from '@shared/domain/workspaceChange';
import { ANY_FILE_EDIT } from './classifyChange';
import { fakeTreeWatch } from './testing/fakeTreeWatch';
import { WorkspaceWatcher } from './WorkspaceWatcher';

let workspacePath: string;

beforeEach(() => {
  vi.useFakeTimers();
  workspacePath = mkdtempSync(join(tmpdir(), 'uvcs-watch-'));
});

afterEach(() => {
  vi.useRealTimers();
});

/** A watcher of a workspace whose tree watch reports what the test says, on this machine's platform by default. */
function watching({ coverage: treeCoverage = 'full' as WatchCoverage, mayHaveMissedEdits = false, platform = process.platform } = {}) {
  const tree = fakeTreeWatch({ coverage: treeCoverage, mayHaveMissedEdits });
  const changes: WorkspaceChange[] = [];
  let broken = 0;
  const watcher = new WorkspaceWatcher(workspacePath, (change) => changes.push(change), () => broken++, platform, tree.create);
  const coverage = watcher.start();
  /** The tree watch saw the item at a `/`-separated path change (`rename`: added, deleted or moved; null: it lost track). */
  const event = (kind: 'rename' | 'change', path: string | null): void => (path === null ? tree.lost() : tree.item(path, kind === 'rename'));
  return { watcher, changes, coverage, tree, event, timesBroken: () => broken };
}

const fileEdit = (folder: string, pathsChanged = false): WorkspaceChange => ({ content: true, pathsChanged, metadata: false, folders: [folder] });
const WORKSPACE_STATE: WorkspaceChange = { content: false, pathsChanged: false, metadata: true, folders: [] };

describe('WorkspaceWatcher coalesces bursts', () => {
  it('into one change once events stop for 300 ms', () => {
    const { event, changes } = watching();

    event('change', 'src/a.ts');
    vi.advanceTimersByTime(200);
    event('change', 'src/b.ts');
    vi.advanceTimersByTime(299);
    expect(changes).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(changes).toEqual([fileEdit('src')]);
  });

  it('reporting at least every 2 s during a long stream of writes', () => {
    const { event, changes } = watching();

    for (let elapsed = 0; elapsed < 2000; elapsed += 100) {
      event('change', 'src/a.ts');
      vi.advanceTimersByTime(100);
    }
    expect(changes).toHaveLength(1);
  });

  it('naming every folder touched', () => {
    const { event, changes } = watching();

    event('change', 'src/a.ts');
    event('rename', 'README.md');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([{ content: true, pathsChanged: true, metadata: false, folders: ['src', ''] }]);
  });
});

describe('WorkspaceWatcher tells apart', () => {
  const reported = (path: string | null, kind: 'rename' | 'change' = 'change'): WorkspaceChange[] => {
    const { event, changes } = watching();
    event(kind, path);
    vi.advanceTimersByTime(300);
    return changes;
  };

  it('file edits, and additions, deletions and moves', () => {
    expect(reported('src/a.ts')).toEqual([fileEdit('src')]);
    expect(reported('src/new.ts', 'rename')).toEqual([fileEdit('src', true)]);
  });

  it("cm's rewrites of the workspace state in .plastic, whoever ran cm", () => {
    expect(reported('.plastic/plastic.selector')).toEqual([WORKSPACE_STATE]);
    expect(reported('.plastic/plastic.wktree')).toEqual([WORKSPACE_STATE]);
    expect(reported('.plastic/changelists/default.xml')).toEqual([WORKSPACE_STATE]);
  });

  it('from the lock and temp files every cm read writes, which are noise', () => {
    expect(reported('.plastic/plastic.lock')).toEqual([]);
    expect(reported('.plastic')).toEqual([]);
  });

  it('a burst the platform lost track of (a buffer overflow), which may be anything: everything refreshes', () => {
    expect(reported(null)).toEqual([{ content: true, pathsChanged: true, metadata: true, folders: null }]);
  });
});

describe('WorkspaceWatcher skips what ignore.conf ignores', () => {
  it('from the start, giving the rules to the tree watch before it starts', () => {
    writeFileSync(join(workspacePath, 'ignore.conf'), 'Library\n/Build/Output\n');
    const { event, changes, tree } = watching();
    expect(tree.ignoreRules()).toEqual({ names: new Set(['Library']), rootedPaths: ['Build/Output'] });

    event('change', 'Library/Cache/blob');
    event('change', 'Build/Output/game.exe');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([]);
  });

  it('and as soon as ignore.conf changes, telling the tree watch to follow the new rules', () => {
    const { event, changes, tree } = watching();
    writeFileSync(join(workspacePath, 'ignore.conf'), 'Temp\n');
    event('change', 'ignore.conf');
    expect(tree.rulesFollowed()).toBe(1);
    expect(tree.ignoreRules()?.names).toEqual(new Set(['Temp']));
    vi.advanceTimersByTime(300);
    changes.length = 0;

    event('change', 'Temp/log.txt');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([]);
  });
});

describe("WorkspaceWatcher drops what the app's own writes cause", () => {
  it('while the write runs and a moment after, then reports again', async () => {
    const { watcher, event, changes } = watching();
    let finish = (): void => {};
    watcher.ignoreOwnWrite(new Promise<void>((resolve) => (finish = resolve)));

    event('change', 'src/a.ts');
    finish();
    await vi.advanceTimersByTimeAsync(0);
    event('change', '.plastic/plastic.changes');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([]);

    event('change', 'src/b.ts');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([fileEdit('src')]);
  });

  it('even when the write fails', async () => {
    const { watcher, event, changes } = watching();
    watcher.ignoreOwnWrite(Promise.reject(new Error('cm failed')));
    await vi.advanceTimersByTimeAsync(250);

    event('change', 'src/b.ts');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([fileEdit('src')]);
  });

  it('including the changes gathered just before it started: the app refreshes after it anyway', () => {
    const { watcher, event, changes } = watching();

    event('change', 'src/a.ts');
    watcher.ignoreOwnWrite(new Promise(() => {}));
    vi.advanceTimersByTime(2000);
    expect(changes).toEqual([]);
  });

  it("only the changelist rewrites of a read that writes them back, and nobody else's edits", () => {
    const { watcher, event, changes } = watching();
    watcher.ignoreOwnWrite(new Promise(() => {}), 'changelists');

    event('change', '.plastic/changelists/default.xml');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([]);

    event('change', 'src/a.ts');
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([fileEdit('src')]);
  });
});

describe('WorkspaceWatcher', () => {
  it('reports nothing once stopped, not even a burst gathered before, and lets its tree watch go', () => {
    const { watcher, event, changes, tree } = watching();

    event('change', 'src/a.ts');
    watcher.stop();
    vi.advanceTimersByTime(2000);
    expect(changes).toEqual([]);
    expect(tree.closed()).toBe(true);
  });

  it('answers how much the tree watch sees', async () => {
    expect(await watching().coverage).toBe('full');
    expect(await watching({ coverage: 'partial' }).coverage).toBe('partial');
  });

  it('reports files edited anywhere once a tree watch that took a while to start sees every folder: an edit made meanwhile went unseen', async () => {
    const { coverage, changes } = watching({ mayHaveMissedEdits: true });

    expect(changes).toEqual([]);
    expect(await coverage).toBe('full');
    expect(changes).toEqual([ANY_FILE_EDIT]);
  });

  it('reports nothing when it starts watching in one go, or watches only part (the windows refresh on focus)', async () => {
    const atOnce = watching();
    expect(await atOnce.coverage).toBe('full');
    const partial = watching({ coverage: 'partial', mayHaveMissedEdits: true });
    expect(await partial.coverage).toBe('partial');
    expect([...atOnce.changes, ...partial.changes]).toEqual([]);
  });

  it('tells once that its watch broke, however many parts of the tree go', async () => {
    const { coverage, tree, timesBroken } = watching();
    await coverage;

    tree.break();
    tree.break();
    expect(timesBroken()).toBe(1);
  });

  it('tells nothing more of a watch that was partial from the start: the windows were told it is', async () => {
    const { coverage, tree, timesBroken } = watching({ coverage: 'partial' });
    await coverage;

    tree.break();
    expect(timesBroken()).toBe(0);
  });

  it('tells whether a command ran in the workspace, a Windows folder whatever its letter case', () => {
    const { watcher } = watching();
    expect(watcher.covers(join(workspacePath, 'src'))).toBe(true);
    expect(watcher.covers(join(workspacePath, '..', 'other'))).toBe(false);

    const onWindows = new WorkspaceWatcher('C:\\Work\\game', () => {}, () => {}, 'win32', fakeTreeWatch().create);
    expect(onWindows.covers('c:\\work\\GAME\\src')).toBe(true);
    expect(onWindows.covers('C:\\Work\\game2')).toBe(false);
  });
});
