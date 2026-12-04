import { describe, expect, it } from 'vitest';
import type { IncomingChanges } from '@shared/domain/incoming';
import { incomingDiffs, incomingHeaderSubtitle, incomingRefreshFailed, incomingViewState } from './incomingViewState';

describe('incomingDiffs', () => {
  it('has no diff to keep expanded once up to date, off a branch, or failing with nothing read', () => {
    expect(incomingDiffs('upToDate')).toBe('none');
    expect(incomingDiffs('notOnBranch')).toBe('none');
    expect(incomingDiffs('failed')).toBe('none');
  });

  it('is reading, or has changes coming in to diff', () => {
    expect(incomingDiffs('reading')).toBe('reading');
    expect(incomingDiffs('incoming')).toBe('some');
    expect(incomingDiffs('partial')).toBe('some');
  });
});

const details = { changesets: [], moreChangesets: false, files: [], conflicts: [], blockedPaths: [] };
const behind: IncomingChanges = {
  branch: '/main',
  loadedChangeset: 40,
  headChangeset: 43,
  changesetCount: 3,
  countCapped: false,
  authors: ['ana@example.com'],
  ...details,
};
const upToDate: IncomingChanges = { ...behind, headChangeset: 40, changesetCount: 0, authors: [] };
const offBranch: IncomingChanges = { branch: null, changesetCount: 0, countCapped: false, authors: [], ...details };

/** The check tells nothing that takes the view over: it doesn't wait for a first update, nor see a workspace with nothing downloaded. */
const NO_NEWS = { summary: undefined, downloading: false };

describe('incomingViewState', () => {
  it('reads until the check first answers', () => {
    expect(incomingViewState(undefined, true, false, NO_NEWS)).toEqual({ kind: 'reading' });
  });

  it("says it couldn't check when the read failed", () => {
    expect(incomingViewState(undefined, false, true, NO_NEWS)).toEqual({ kind: 'failed' });
  });

  it('keeps what it read when reading again fails, as the workspace screen does', () => {
    expect(incomingViewState(behind, false, true, NO_NEWS)).toEqual({ kind: 'incoming', incoming: behind });
  });

  it('says nothing comes in off a branch', () => {
    expect(incomingViewState(offBranch, false, false, NO_NEWS)).toEqual({ kind: 'notOnBranch' });
  });

  it('is up to date with nothing new on the branch, and lists what came in otherwise', () => {
    expect(incomingViewState(upToDate, false, false, NO_NEWS)).toEqual({ kind: 'upToDate' });
    expect(incomingViewState(behind, false, false, NO_NEWS)).toEqual({ kind: 'incoming', incoming: behind });
  });

  it('reads again, never listing what an update just brought, once the workspace loads another changeset', () => {
    const updated = { summary: { ...behind, loadedChangeset: 43, changesetCount: 0, authors: [] }, downloading: false };
    expect(incomingViewState(behind, false, false, updated)).toEqual({ kind: 'reading' });
  });

  it('keeps listing what came in while the check sees the head move on', () => {
    const headMoved = { summary: { ...behind, headChangeset: 45, changesetCount: 5 }, downloading: false };
    expect(incomingViewState(behind, false, false, headMoved)).toEqual({ kind: 'incoming', incoming: behind });
  });
});

describe('incomingViewState in a partial workspace', () => {
  const item = { kind: 'changed', path: 'Code/Ship.cs', isDirectory: false, conflict: false, loadedRevisionId: 1, headRevisionId: 2 } as const;
  const partial: IncomingChanges = { branch: '/main', partial: true, headChangeset: 43, items: [item] };

  it('lists the items the head would change', () => {
    expect(incomingViewState(partial, false, false, NO_NEWS)).toEqual({ kind: 'partial', incoming: partial });
  });

  it('is up to date once no loaded item differs from the head, at no one changeset to count changesets from', () => {
    expect(incomingViewState({ ...partial, items: [] }, false, false, NO_NEWS)).toEqual({ kind: 'upToDate' });
  });
});

describe('incomingRefreshFailed', () => {
  it('says the check failed when it keeps what an earlier read found', () => {
    expect(incomingRefreshFailed(behind, true)).toBe(true);
    expect(incomingRefreshFailed(upToDate, true)).toBe(true);
  });

  it('has nothing to say when the read answered, or when the failure takes the whole view', () => {
    expect(incomingRefreshFailed(behind, false)).toBe(false);
    expect(incomingRefreshFailed(undefined, true)).toBe(false);
  });
});

describe('incomingHeaderSubtitle', () => {
  it('says what came in on the branch, tipped with its name, and that the check failed when it did', () => {
    expect(incomingHeaderSubtitle(behind, '3 new on main', false)).toEqual({ branchWords: { words: '3 new on main', branch: '/main' }, refreshFailed: false });
    expect(incomingHeaderSubtitle(behind, '3 new on main', true)).toEqual({ branchWords: { words: '3 new on main', branch: '/main' }, refreshFailed: true });
  });

  it('says nothing off a branch, while reading, or with no words yet, so the header holds no empty line', () => {
    expect(incomingHeaderSubtitle(offBranch, undefined, false)).toBeUndefined();
    expect(incomingHeaderSubtitle(undefined, undefined, false)).toBeUndefined();
    expect(incomingHeaderSubtitle(behind, undefined, false)).toBeUndefined();
  });
});

describe('incomingViewState in a workspace that has downloaded nothing', () => {
  const nothingDownloaded = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 } as const;

  it('says so with what the check saw, while the incoming changes are never read: never the whole history', () => {
    expect(incomingViewState(undefined, true, false, { summary: nothingDownloaded, downloading: false })).toEqual({ kind: 'nothingDownloaded', branch: '/main' });
  });

  it('says so with what a read told when the check failed', () => {
    expect(incomingViewState(nothingDownloaded, false, false, NO_NEWS)).toEqual({ kind: 'nothingDownloaded', branch: '/main' });
  });

  it('says its files are downloading while its first update runs, with nothing read', () => {
    expect(incomingViewState(undefined, true, false, { summary: undefined, downloading: true })).toEqual({ kind: 'downloading' });
  });

  it('lists no diffs', () => {
    expect(incomingDiffs('nothingDownloaded')).toBe('none');
    expect(incomingDiffs('downloading')).toBe('none');
  });
});
