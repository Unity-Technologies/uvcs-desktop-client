import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { changesDownloadsScope, endedScopes, openDownloadsScopes, pageDownloadsScope } from './downloadsScopes';
import { NO_KEPT_VIEWS } from './keptViews';
import type { Page } from './pages';

const diff = (changesetId: number, focusPath?: string): Page => ({ kind: 'diff', title: `Changeset ${changesetId}`, target: { kind: 'changeset', changesetId }, ...(focusPath && { focusPath }) });
const review = (tab: 'conversation' | 'changes'): Page => ({ kind: 'codeReview', reviewId: 41, tab });

describe('pageDownloadsScope', () => {
  it('names what the page shows: two diffs apart, the same diff opened again alike', () => {
    expect(pageDownloadsScope(diff(12))).not.toBe(pageDownloadsScope(diff(13)));
    expect(pageDownloadsScope(diff(12))).toBe(pageDownloadsScope(diff(12)));
  });

  it("keeps one scope for a review as it moves within itself (its tabs replace the page)", () => {
    expect(pageDownloadsScope(review('conversation'))).toBe(pageDownloadsScope(review('changes')));
  });
});

describe('openDownloadsScopes', () => {
  it("holds every page the window still has: shown, under another, kept under another view, a merge set aside", () => {
    const merge: Page = { kind: 'merge', request: { kind: 'merge', sourceSpec: 'br:/main/task' } };
    const open = openDownloadsScopes(
      {
        pages: [diff(1), diff(2)],
        kept: { stacks: { branches: [diff(3)] }, recent: ['branches'] },
        merge: { id: 1, page: merge, workspacePath: '/wk', settled: false },
      },
      repositoryPlace('game@local'),
    );

    expect(open).toEqual(new Set([diff(1), diff(2), diff(3), merge].map(pageDownloadsScope)));
  });

  it("holds Changes of the workspace shown, and none for a repository explored or the home screen", () => {
    const none = { pages: [], kept: NO_KEPT_VIEWS, merge: null };

    expect(openDownloadsScopes(none, workspacePlace('/wk'))).toEqual(new Set([changesDownloadsScope('/wk')]));
    expect(openDownloadsScopes(none, repositoryPlace('game@local'))).toEqual(new Set());
    expect(openDownloadsScopes(none, null)).toEqual(new Set());
  });
});

describe('endedScopes', () => {
  it('names those open before and not now', () => {
    expect(endedScopes(new Set(['a', 'b', 'c']), new Set(['b', 'd']))).toEqual(['a', 'c']);
  });
});
