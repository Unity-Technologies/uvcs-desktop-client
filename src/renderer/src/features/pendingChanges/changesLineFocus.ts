import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { FocusedLines } from '../../app/navigation/pages';
import type { SelectedLines } from '../diff/selectedLinesStore';
import type { FoundText } from '../diff/viewer/codeFind';
import type { LineLinks } from '../diff/viewer/lineLinks';

/** Lines of a pending change to show, asked for from outside Changes: a link's (`uvcs:///wk/-/changes/a.cs#L42`). */
interface LineFocusRequest {
  workspacePath: string;
  /** The change's path, as Changes lists it (`PendingChange.path`). */
  path: string;
  lines: FocusedLines;
}

const useLineFocusRequests = create<{ request: LineFocusRequest | null }>(() => ({ request: null }));

/**
 * Asks Changes to show lines of a pending change: its diff scrolls to them and marks them once it shows that change
 * (select it with `selectInView(workspacePath, 'changes', …)` and go to Changes). One request at a time, taken once.
 */
export function requestLineFocus(workspacePath: string, path: string, lines: FocusedLines): void {
  useLineFocusRequests.setState({ request: { workspacePath, path, lines } });
}

/** The request, if it is for this change of this workspace. */
export function lineFocusRequestFor(request: LineFocusRequest | null, workspacePath: string, path: string): FocusedLines | undefined {
  return request && request.workspacePath === workspacePath && request.path === path ? request.lines : undefined;
}

/** The lines taken for a change, while the diff shows that change: none once it shows another. */
export function linesTakenFor(taken: { path: string; lines: FocusedLines } | null, path: string): FocusedLines | undefined {
  return taken?.path === path ? taken.lines : undefined;
}

/**
 * The lines asked for in the change a diff shows (`requestLineFocus`), taken once it shows it; dropped once it shows
 * another, so coming back leaves the diff where the user left it.
 */
export function useRequestedLineFocus(workspacePath: string, path: string): FocusedLines | undefined {
  const request = useLineFocusRequests((state) => state.request);
  const [taken, setTaken] = useState<{ path: string; lines: FocusedLines } | null>(null);
  useEffect(() => {
    const lines = lineFocusRequestFor(request, workspacePath, path);
    if (!lines) return;
    setTaken({ path, lines });
    useLineFocusRequests.setState({ request: null });
  }, [request, workspacePath, path]);
  const lines = linesTakenFor(taken, path);
  // Adjusted while rendering: another change shown drops them, so coming back doesn't scroll there again.
  if (taken && !lines) setTaken(null);
  return lines;
}

/** A line Find in files found in a change (`useChangesFindInFiles`): the change's diff opens on it, its matches marked. */
export interface FoundLine {
  lines: SelectedLines;
  text: FoundText;
}

/**
 * What the diff of the change at `path` does with its lines: it opens on the line Find in files found there, its
 * matches marked; else on a link's lines (`useRequestedLineFocus`). Changes offers no link of its own: its lines
 * aren't published.
 */
export function changeLineLinks(path: string, requested: FocusedLines | undefined, found: FoundLine | null): LineLinks {
  if (found?.lines.path === path) return { focus: found.lines, focusFind: found.text, publishes: false };
  return { focus: requested ? { path, lines: requested } : null, publishes: false };
}

/**
 * Whether the line found stays marked with `shownPath`'s change on screen: while its change shows, or no change shows
 * yet. Once another change shows, it goes, so coming back leaves that diff where it was. Set only once its change is
 * selected (`useChangesFindInFiles`), after any unsaved edits were settled.
 */
export function keepsFound(found: FoundLine, shownPath: string | undefined): boolean {
  return shownPath === undefined || found.lines.path === shownPath;
}

/**
 * The asset whose `.meta` diff shows instead of it, once a line was found: a line found in the asset shows the asset,
 * whatever the toggle said; anything else leaves the toggle as it is.
 */
export function metaShownWithFound(metaShownFor: string | null, found: FoundLine | null, assetPath: string): string | null {
  return found?.lines.path === assetPath ? null : metaShownFor;
}
