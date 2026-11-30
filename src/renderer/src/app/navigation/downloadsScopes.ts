// What a window's pages and views downloaded to read (Find in files, a model's materials) is kept for them by the main
// process while they're open (docs/features/find-in-files.md "What's kept, and for how long"). Each names its
// downloads with a scope: a page's is what it shows, Changes' is its workspace's, and what's read outside both is the
// window's. A page's scope ends as the page closes, wherever it was kept (`releaseDownloadsOfClosedPages`).

import { createContext, useContext } from 'react';
import type { Place } from '@shared/domain/place';
import type { KeptViews } from './keptViews';
import type { MergeInProgress } from './mergeInProgress';
import type { Page } from './pages';

/** What's read outside any page or Changes (a details panel's diff): kept until the window closes. */
export const WINDOW_DOWNLOADS_SCOPE = 'window';

/**
 * A page's scope: what it shows, so a page and the one it moves within (a review's tabs, `replacePage`) share one, as
 * two pages showing the same do. Built anew from the page on every render, never kept.
 */
export function pageDownloadsScope(page: Page): string {
  if (page.kind === 'codeReview') return `codeReview:${page.reviewId}`;
  return `${page.kind}:${JSON.stringify(page)}`;
}

/** Changes' scope, by its workspace: what its searches downloaded, the versions before of its changes. */
export function changesDownloadsScope(workspacePath: string): string {
  return `changes:${workspacePath}`;
}

/** What the window's navigation holds: the pages it shows, those its other views keep, and a merge set aside. */
export interface OpenPages {
  pages: readonly Page[];
  kept: KeptViews;
  merge: MergeInProgress | null;
}

/**
 * The scopes the window has open: every page it still has (shown, kept under another view, a merge set aside) and
 * Changes of the workspace it shows. A page under another isn't drawn, but Back shows it again, its downloads kept.
 */
export function openDownloadsScopes({ pages, kept, merge }: OpenPages, place: Place | null): Set<string> {
  const all = [...pages, ...Object.values(kept.stacks).flat(), ...(merge ? [merge.page] : [])];
  const scopes = new Set(all.map(pageDownloadsScope));
  if (place?.kind === 'workspace') scopes.add(changesDownloadsScope(place.workspacePath));
  return scopes;
}

/** The scopes open before and not now: their downloads are no longer needed. */
export function endedScopes(before: ReadonlySet<string>, now: ReadonlySet<string>): string[] {
  return [...before].filter((scope) => !now.has(scope));
}

/** The scope of the page around, or the window's outside any. */
export const DownloadsScopeContext = createContext(WINDOW_DOWNLOADS_SCOPE);

export function useDownloadsScope(): string {
  return useContext(DownloadsScopeContext);
}
