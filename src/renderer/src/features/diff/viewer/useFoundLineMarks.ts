import { useMemo, type RefObject } from 'react';
import type { DiffSide } from './changeBlocks';
import { foundLineMarks, type FindSeed } from './codeFind';
import { sideLineRowSelector } from './pierreDom';
import { useDiffShadowRoot } from './useDiffShadowRoot';
import { useWordMarks, type WordMarkColors } from './useWordMarks';

const FOUND: WordMarkColors = { deletions: 'var(--bg-match)', additions: 'var(--bg-match)' };

/**
 * Marks what Find in files found at the line it opened the diff on, on each side it's on (`foundLineMarks`), in the search's match color,
 * on the rows on screen. The line itself is scrolled to and selected as a link's lines are (`useLineLinks`); no Find
 * bar opens, so ⌘F stays the diff's own search.
 */
export function useFoundLineMarks(containerRef: RefObject<HTMLElement | null>, seed: FindSeed | null, textOf: (side: DiffSide) => string): void {
  const root = useDiffShadowRoot(containerRef);
  const before = seed?.lines.deletions === undefined ? '' : textOf('deletions');
  const after = seed?.lines.additions === undefined ? '' : textOf('additions');
  const marks = useMemo(() => (seed ? foundLineMarks(seed, (side) => (side === 'deletions' ? before : after)) : { deletions: new Map(), additions: new Map() }), [seed, before, after]);
  useWordMarks(containerRef, root, marks, FOUND, sideLineRowSelector);
}
