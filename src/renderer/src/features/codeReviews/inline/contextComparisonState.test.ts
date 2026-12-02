import { describe, expect, it } from 'vitest';
import type { ReviewComment } from '@shared/domain/reviewConversation';
import { threadsOf } from '../conversation/reviewThreads';
import type { ContextEntry, OnScreen, ShownEntry } from './commentContext';
import { contextComparisonState } from './contextComparisonState';
import type { LineThread } from './fileThreads';

const REPOSITORY = 'game@local';
const PLAYER: ShownEntry = { status: 'changed', path: 'src/Player.cs', baseRevisionId: 10, revisionId: 30, repository: REPOSITORY };
const OTHER: ShownEntry = { status: 'changed', path: 'src/Enemy.cs', baseRevisionId: 11, revisionId: 31, repository: REPOSITORY };
const ON_SCREEN: OnScreen = { view: { kind: 'whole' }, entry: PLAYER };
const READ: ContextEntry = { kind: 'read', target: { kind: 'changeset', changesetId: 8 } };

function threadOn(revisionId: number, fields: Partial<ReviewComment> = {}, replies: Partial<ReviewComment>[] = []): LineThread {
  const root: ReviewComment = {
    id: 1,
    guid: 'g1',
    author: 'ana',
    date: '2026-11-06T10:00:00Z',
    text: 'Rename it',
    kind: 'changeRequest',
    anchor: { kind: 'line', revisionId, itemId: 7, path: '/src/Player.cs', firstLine: 12, lastLine: 12 },
    ...fields,
  };
  const answers = replies.map((reply, index): ReviewComment => ({ ...root, id: 2 + index, guid: `r${index}`, kind: 'comment', parentId: 1, ...reply }));
  return threadsOf([root, ...answers])[0] as LineThread;
}

const open = threadOn(30);
const applied = threadOn(20, { appliedInChangeset: 40 });

describe('contextComparisonState', () => {
  it('compares from the diff on screen, reading nothing', () => {
    const state = contextComparisonState({ thread: open, view: 'commented', repository: REPOSITORY, onScreen: ON_SCREEN, source: { kind: 'onScreen' }, read: {} });

    expect(state).toMatchObject({ kind: 'comparison', comparison: { side: 'additions', firstLine: 12, lastLine: 12 } });
  });

  it('waits for the diff it reads, and says why when that read fails', () => {
    const input = { thread: open, view: 'commented', repository: REPOSITORY, onScreen: null, source: READ } as const;

    expect(contextComparisonState({ ...input, read: {} })).toEqual({ kind: 'reading' });
    expect(contextComparisonState({ ...input, read: { error: new Error('The changeset was deleted') } })).toEqual({ kind: 'error', message: 'The changeset was deleted' });
  });

  it('finds the commented file among the files of the diff read', () => {
    const state = contextComparisonState({ thread: open, view: 'commented', repository: REPOSITORY, onScreen: null, source: READ, read: { data: [OTHER, PLAYER] } });

    expect(state).toMatchObject({ kind: 'comparison', comparison: { fileName: 'src/Player.cs' } });
  });

  it("says the changeset that applied a change request didn't change its file when it isn't among that changeset's", () => {
    const state = contextComparisonState({ thread: applied, view: 'since', repository: REPOSITORY, onScreen: null, source: READ, read: { data: [OTHER] } });

    // Shown with the thread: an empty box said only that, the comment nowhere.
    expect(state).toEqual({ kind: 'notInChangeset', changesetId: 40, text: "Changeset 40 didn't change this file" });
  });

  it("shows the thread and says so when its file hasn't changed since, never an empty box with the thread nowhere", () => {
    // The review's newest version is the one commented on: "Since then" would compare a version with itself.
    const discarded = threadOn(30, {}, [{ kind: 'discard' }]);
    const state = contextComparisonState({ thread: discarded, view: 'since', repository: REPOSITORY, onScreen: ON_SCREEN, source: { kind: 'onScreen' }, read: {} });

    expect(state).toEqual({ kind: 'unchangedSince', text: "This file hasn't changed since then" });
  });

  it('shows how a change request was applied by the changeset that made the version commented on, never that nothing changed', () => {
    const appliedThere = threadOn(30, { appliedInChangeset: 40 });
    const state = contextComparisonState({ thread: appliedThere, view: 'since', repository: REPOSITORY, onScreen: null, source: READ, read: { data: [PLAYER] } });

    expect(state).toMatchObject({ kind: 'comparison', comparison: { side: 'additions' } });
  });

  it('compares a file changed since with its newest version', () => {
    const discarded = threadOn(20, {}, [{ kind: 'discard' }]);
    const state = contextComparisonState({ thread: discarded, view: 'since', repository: REPOSITORY, onScreen: ON_SCREEN, source: { kind: 'onScreen' }, read: {} });

    expect(state).toMatchObject({ kind: 'comparison', comparison: { side: 'deletions' } });
  });

  it("can't find the diff a thread was written on in a review whose target is unknown", () => {
    const state = contextComparisonState({ thread: open, view: 'commented', repository: REPOSITORY, onScreen: null, source: { kind: 'none' }, read: {} });

    expect(state).toEqual({ kind: 'missing', text: "Couldn't find the diff it was written on" });
  });

  it('shows what was done since to a file the review deletes, which has no entry to compare with', () => {
    const state = contextComparisonState({ thread: open, view: 'since', repository: REPOSITORY, onScreen: null, source: { kind: 'none' }, read: {} });

    expect(state).toMatchObject({ kind: 'comparison', comparison: { modified: { kind: 'empty' }, side: 'deletions' } });
  });

  describe('a file the changeset that applied it replaced', () => {
    const replaced: ShownEntry = { ...PLAYER, baseRevisionId: 20, revisionId: 25, replaced: true };
    const moved: ShownEntry = { ...PLAYER, oldPath: 'src/Score.cs', baseRevisionId: 5 };
    const WHOLE: ContextEntry = { kind: 'read', target: { kind: 'branch', branch: '/main/task' } };
    const input = { thread: applied, view: 'since', repository: REPOSITORY, onScreen: null, source: READ, read: { data: [replaced] } } as const;

    it("waits for the review's whole diff, then shows the move it made", () => {
      expect(contextComparisonState({ ...input, replacedHistory: { source: WHOLE, read: {} } })).toEqual({ kind: 'reading' });
      expect(contextComparisonState({ ...input, replacedHistory: { source: WHOLE, read: { data: [OTHER, moved] } } })).toMatchObject({ kind: 'comparison', comparison: { moved: { from: 'src/Score.cs' }, side: 'additions' } });
    });

    it('compares it as any other file when that read fails: the move is a detail, never a dead end', () => {
      const state = contextComparisonState({ ...input, replacedHistory: { source: WHOLE, read: { error: new Error('offline') } } });

      expect(state).toMatchObject({ kind: 'comparison', comparison: { side: 'deletions' } });
      expect(state.kind === 'comparison' && state.comparison.moved).toBeUndefined();
    });
  });
});
