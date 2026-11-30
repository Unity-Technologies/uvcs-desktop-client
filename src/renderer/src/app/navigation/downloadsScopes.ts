// What a window's pages and views downloaded to read (Find in files, a model's materials) is kept for them by the main
// process while they're open (docs/features/find-in-files.md "What's kept, and for how long"). Each names its
// downloads with a scope of its own, never named again once it ended (the main process keeps nothing read under it
// after): a page's, each time it opens; Changes', each time its place opens; and the window's for what's read outside
// both. A page's scope ends as the page closes, wherever it was kept (`releaseDownloadsOfClosedPages`).

import { createContext, useContext } from 'react';
import type { Place } from '@shared/domain/place';
import type { KeptViews } from './keptViews';
import type { MergeInProgress } from './mergeInProgress';
import type { Page } from './pages';

/** What's read outside any page or Changes (a details panel's diff): kept until the window closes. */
export const WINDOW_DOWNLOADS_SCOPE = 'window';

/** Each page's scope, by the page as the navigation holds it: a page opened again is another page, with another scope. */
const pageScopes = new WeakMap<Page, string>();
/** Each place's Changes scope, by the place as the session holds it: opened again, it's another place. */
const changesScopes = new WeakMap<Place, string>();

/** A page's scope: its own, unique across windows and reloads, so one ended is never named again. */
export function pageDownloadsScope(page: Page): string {
  let scope = pageScopes.get(page);
  if (scope === undefined) pageScopes.set(page, (scope = `page:${crypto.randomUUID()}`));
  return scope;
}

/**
 * The page `to` takes `from`'s place as it moves within itself (a review's tabs, `replacePage`; a place in it,
 * `movesWithinTop`): it keeps its scope, and what it downloaded.
 */
export function carryDownloadsScope(from: Page | undefined, to: Page): void {
  if (from && from !== to) pageScopes.set(to, pageDownloadsScope(from));
}

/** Changes' scope while the window shows `place`: what its searches and model diffs downloaded. */
export function changesDownloadsScope(place: Place): string {
  let scope = changesScopes.get(place);
  if (scope === undefined) changesScopes.set(place, (scope = `changes:${crypto.randomUUID()}`));
  return scope;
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
  if (place?.kind === 'workspace') scopes.add(changesDownloadsScope(place));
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
