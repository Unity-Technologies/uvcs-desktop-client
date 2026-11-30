import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { carryDownloadsScope, changesDownloadsScope, endedScopes, openDownloadsScopes, pageDownloadsScope } from './downloadsScopes';
import { NO_KEPT_VIEWS } from './keptViews';
import type { Page } from './pages';

const diff = (changesetId: number): Page => ({ kind: 'diff', title: `Changeset ${changesetId}`, target: { kind: 'changeset', changesetId } });

describe('pageDownloadsScope', () => {
  it('names each page on its own, the same page always alike: one opened again is another page', () => {
    const page = diff(12);

    expect(pageDownloadsScope(page)).toBe(pageDownloadsScope(page));
    expect(pageDownloadsScope(diff(12))).not.toBe(pageDownloadsScope(page));
  });

  it('carries a page’s scope to the one that takes its place as it moves within itself (a review’s tabs)', () => {
    const conversation: Page = { kind: 'codeReview', reviewId: 41, tab: 'conversation' };
    const changes: Page = { kind: 'codeReview', reviewId: 41, tab: 'changes' };

    carryDownloadsScope(conversation, changes);

    expect(pageDownloadsScope(changes)).toBe(pageDownloadsScope(conversation));
  });
});

describe('changesDownloadsScope', () => {
  it('names each time a place opens on its own: a workspace opened again is another scope', () => {
    const place = workspacePlace('/wk');

    expect(changesDownloadsScope(place)).toBe(changesDownloadsScope(place));
    expect(changesDownloadsScope(workspacePlace('/wk'))).not.toBe(changesDownloadsScope(place));
  });
});

describe('openDownloadsScopes', () => {
  it('holds every page the window still has: shown, under another, kept under another view, a merge set aside', () => {
    const pages = [diff(1), diff(2), diff(3)];
    const merge: Page = { kind: 'merge', request: { kind: 'merge', sourceSpec: 'br:/main/task' } };
    const open = openDownloadsScopes(
      {
        pages: pages.slice(0, 2),
        kept: { stacks: { branches: [pages[2]!] }, recent: ['branches'] },
        merge: { id: 1, page: merge, workspacePath: '/wk', settled: false },
      },
      repositoryPlace('game@local'),
    );

    expect(open).toEqual(new Set([...pages, merge].map(pageDownloadsScope)));
  });

  it('holds Changes of the workspace shown, and none for a repository explored or the home screen', () => {
    const none = { pages: [], kept: NO_KEPT_VIEWS, merge: null };
    const workspace = workspacePlace('/wk');

    expect(openDownloadsScopes(none, workspace)).toEqual(new Set([changesDownloadsScope(workspace)]));
    expect(openDownloadsScopes(none, repositoryPlace('game@local'))).toEqual(new Set());
    expect(openDownloadsScopes(none, null)).toEqual(new Set());
  });
});

describe('endedScopes', () => {
  it('names those open before and not now', () => {
    expect(endedScopes(new Set(['a', 'b', 'c']), new Set(['b', 'd']))).toEqual(['a', 'c']);
  });
});
