import type { LineExpansion } from '@pierre/diffs';
import type { Editor } from '@pierre/diffs/edit';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { focusAs } from '../../../lib/focusRing';
import type { ChangedLine, DiffSide } from './changeBlocks';
import {
  canReplace,
  findOpening,
  findBarRight,
  firstMatchFrom,
  matchCountWords,
  matchMarks,
  findAgainKey,
  placeAfterReplace,
  replaceAllEdits,
  replaceEdits,
  rowNeedsScroll,
  shownMatchMarks,
  sidewaysScrollBy,
  sideToFind,
  steppedMatch,
  type FindMode,
  type TextPlace,
} from './codeFind';
import { findInText, MAX_MATCHES, type CodeMatch, type FindOptions } from '@shared/textSearch';
import { lineUnderPointer } from './lineActions';
import { cutLineExpansion, paneRect, pierreShadowRoot, rowTextRange, rowUnderPointer, sideLineRowSelector, typedOutsideCode } from './pierreDom';
import { useDiffShadowRoot } from './useDiffShadowRoot';
import { useWordMarks, type WordMarkColors } from './useWordMarks';
import { searchKeyMode } from './pierreSearchKeys';

interface CodeFindOptions {
  /** The scrolling element around the diff. */
  containerRef: RefObject<HTMLElement | null>;
  /** Each side's text as shown. */
  textOf: (side: DiffSide) => string;
  /** The one side the diff shows alone; null for two. */
  onlySide: DiffSide | null;
  /** The newer side is typed into: the search there replaces too (`canReplace`). */
  typedInto: boolean;
  /** Pierre's editor of the text typed into, which takes the replacements; none where nothing is typed into. */
  editor?: RefObject<Editor | null>;
  /** Scrolls the diff to a line, unfolding the region that holds it (`scrollToShownLine`). */
  scrollTo: (container: HTMLElement, line: ChangedLine) => void;
  /**
   * Shows a line Pierre cut whole (`FileDiff.expandLine`, with what `cutLineExpansion` read off the cut row), so a
   * match past the cut is marked and scrolled to; none where nothing is cut (text typed into, which Pierre never cuts).
   */
  showLineWhole?: (expansion: LineExpansion) => void;
}

/** What `CodeFindBar` shows and does. */
export interface CodeFindBarModel {
  inputRef: RefObject<HTMLInputElement | null>;
  /** Pixels from the right of the diff's frame, at the top right of the side searched (`findBarRight`); null at the diff's. */
  right: number | null;
  query: string;
  setQuery: (query: string) => void;
  /** Whether the bar shows its replace field: only over the text typed into (`canReplace`). */
  replacing: boolean;
  /** Shows or hides the replace field; null where the side can't be replaced in. */
  toggleReplace: (() => void) | null;
  /** Shows the replace field where the side can be replaced in (Replace's key in the bar). */
  showReplace: () => void;
  replacement: string;
  setReplacement: (replacement: string) => void;
  /** Replaces the match shown, then shows the next. */
  replace: () => void;
  /** Replaces every match. */
  replaceAll: () => void;
  options: FindOptions;
  setOptions: (options: FindOptions) => void;
  countWords: string;
  hasMatches: boolean;
  step: (backwards: boolean) => void;
  close: () => void;
}

const OTHER_MATCHES: WordMarkColors = { deletions: 'var(--bg-match)', additions: 'var(--bg-match)' };
const SHOWN_MATCH: WordMarkColors = { deletions: 'var(--bg-match-current)', additions: 'var(--bg-match-current)' };
const NO_MATCHES: CodeMatch[] = [];

/**
 * Finding text in a diff, and replacing it in the text typed into (docs/features/diff.md, "Find in the code"). ⌘F in
 * the diff, or Find in its menu, opens the bar on the side last pressed, from the line pressed (`findOpening`); ⌥⌘F
 * (Ctrl+H) or Replace opens it replacing, where that side is typed into (`canReplace`). Pierre's editor never opens its
 * own search panel: the keys that would are taken first (`searchKeyMode`). Every decision is `codeFind`'s; this holds
 * the bar's state, puts replacements into the editor as one change each, marks the matches on the rows on screen (`useWordMarks`, every line's row: `sideLineRowSelector`) and
 * brings the match shown into view.
 */
export function useCodeFind({ containerRef, textOf, onlySide, typedInto, editor, scrollTo, showLineWhole }: CodeFindOptions) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<FindMode>('find');
  const [replacement, setReplacement] = useState('');
  const [side, setSide] = useState<DiffSide>(sideToFind(onlySide, null));
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<FindOptions>({ matchCase: false, wholeWord: false, regex: false });
  const [right, setRight] = useState<number | null>(null);
  // Where the search goes from: the line pressed as it opened, then the match stepped to.
  const [from, setFrom] = useState<TextPlace | null>(null);
  // The line pressed as it opened: past `MAX_MATCHES`, the matches kept are those around it.
  const [startLine, setStartLine] = useState(1);
  const pressed = useRef<ChangedLine | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const latest = useRef({ scrollTo, showLineWhole });
  latest.current = { scrollTo, showLineWhole };

  const shownSide = onlySide ?? side;
  const replaceable = canReplace(shownSide, typedInto);
  const text = textOf(shownSide);
  // Searched in a render after each keystroke shows, which further typing can skip: a big file's search and marks
  // never hold up the text typed.
  const searched = useDeferredValue(text);
  const found = useMemo(
    () => (open ? findInText(searched, query, options, MAX_MATCHES, startLine) : { matches: NO_MATCHES, capped: false }),
    [open, searched, query, options, startLine],
  );
  const current = firstMatchFrom(found.matches, from);
  const shownMatch = current === null ? null : found.matches[current]!;
  // Every match's marks once per search; a step changes only the shown one's, drawn over them.
  const allMarks = useMemo(() => matchMarks(shownSide, found.matches), [shownSide, found.matches]);
  const shownMarks = useMemo(() => shownMatchMarks(shownSide, shownMatch), [shownSide, shownMatch]);

  const root = useDiffShadowRoot(containerRef);
  useWordMarks(containerRef, root, allMarks, OTHER_MATCHES, sideLineRowSelector);
  useWordMarks(containerRef, root, shownMarks, SHOWN_MATCH, sideLineRowSelector);

  // While the bar is open, it stands over its side's pane as the diff is laid out anew (split or unified, a resize).
  useEffect(() => {
    const container = containerRef.current;
    if (!open || !container || !root) return;
    const follow = (): void => setRight(barRight(container, root, shownSide));
    follow();
    const mutations = new MutationObserver(follow);
    mutations.observe(root, { childList: true, subtree: true });
    const resizes = new ResizeObserver(follow);
    resizes.observe(container);
    return () => {
      mutations.disconnect();
      resizes.disconnect();
    };
  }, [open, root, shownSide]);

  // The match shown comes into view when an action of the search asks (opening it, a step, the text searched for, an
  // option, a replacement), never because typing moved it (a line typed above it): the view stays with the caret. A
  // replacement asks for the match after it, which shows once the text typed into has changed (`afterMatch`).
  const matchKey = shownMatch && `${shownSide}:${shownMatch.line}:${shownMatch.start}:${shownMatch.end}`;
  const revealAsked = useRef<{ afterMatch: string | null } | null>(null);
  const [revealCount, setRevealCount] = useState(0);
  const askReveal = (afterMatch: string | null = null): void => {
    revealAsked.current = { afterMatch };
    setRevealCount((count) => count + 1);
  };
  useEffect(() => {
    const asked = revealAsked.current;
    if (!asked || (asked.afterMatch !== null && shownMatch && asked.afterMatch === matchKey)) return;
    revealAsked.current = null;
    const container = containerRef.current;
    if (container && shownMatch) bringIntoView(container, shownSide, shownMatch, latest.current);
  }, [matchKey, revealCount]);

  /**
   * Opens the search on `on` (a side right-clicked), else the side last pressed (`findOpening`), replacing too where
   * `mode` asks and the side is typed into (`canReplace`).
   */
  const openFind = (wanted: FindMode = 'find', on?: DiffSide): void => {
    const opening = findOpening(onlySide, pressed.current, on);
    setSide(opening.side);
    setFrom(opening.from);
    setStartLine(opening.from?.line ?? 1);
    setMode(wanted === 'replace' && canReplace(onlySide ?? opening.side, typedInto) ? 'replace' : 'find');
    setOpen(true);
    askReveal();
    // The field is there once React shows the bar.
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  /** Closes the bar, back to the text typed into where it searched there, else to the diff. */
  const close = (): void => {
    setOpen(false);
    const typed = replaceable ? editor?.current : null;
    if (typed) return typed.focus();
    const container = containerRef.current;
    if (container) focusAs(container, 'app');
  };

  /** Applies `edits` to the text typed into, as one change its history undoes. */
  const applyEdits = (edits: ReturnType<typeof replaceEdits>): boolean => {
    const typed = editor?.current;
    if (!replaceable || !typed || edits.length === 0) return false;
    typed.applyEdits(edits);
    return true;
  };

  /** Replaces the match shown, read again in the text as it is now (the search may wait for typing to pause). */
  const replace = (): void => {
    const now = searched === text ? found : findInText(text, query, options, MAX_MATCHES, startLine);
    const index = firstMatchFrom(now.matches, from);
    if (index === null) return;
    const [edit] = replaceEdits(text, [now.matches[index]!], query, options, replacement);
    if (!applyEdits([edit!])) return;
    askReveal(matchKey);
    setFrom(placeAfterReplace(edit!));
  };

  const replaceAll = (): void => void applyEdits(replaceAllEdits(text, query, options, replacement));

  const step = (backwards: boolean): void => {
    const next = steppedMatch(found.matches.length, current, backwards);
    if (next === null) return;
    const match = found.matches[next]!;
    setFrom({ line: match.line, character: match.start });
    askReveal();
  };

  /** Remembers the row pressed: its side is the one ⌘F searches, from its line. */
  const onPointerDownCapture = (event: PointerEvent): void => {
    const row = rowUnderPointer(event.nativeEvent.composedPath());
    pressed.current = row && lineUnderPointer(row);
  };

  /**
   * The search's keys in the code, taken on their way down, before Pierre's editor, which would open a search panel of
   * its own (`searchKeyMode`): ⌘F finds, ⌥⌘F or Ctrl+H finds and replaces, and while the bar is open ⌘G and ⇧⌘G (F3,
   * Shift+F3) step through the matches (`findAgainKey`). AltGr typing a character goes on to be typed, kept from the
   * editor's keymap. A field of the app's over the code (a review comment's) keeps its keys; the bar stands outside the
   * code and takes its own (`findBarKeyAction`).
   */
  const onKeyDownCapture = (event: KeyboardEvent): void => {
    if (typedOutsideCode(event.target)) return;
    const wanted = searchKeyMode(event.nativeEvent);
    if (wanted === 'type') return event.stopPropagation();
    const again = open && !wanted ? findAgainKey(event.nativeEvent) : null;
    if (!wanted && !again) return;
    event.preventDefault();
    event.stopPropagation();
    if (again) step(again === 'previous');
    else openFind(wanted!);
  };

  const bar: CodeFindBarModel | null = open
    ? {
        inputRef,
        right,
        query,
        setQuery: (typed: string) => {
          setQuery(typed);
          askReveal();
        },
        replacing: mode === 'replace' && replaceable,
        toggleReplace: replaceable ? () => setMode(mode === 'replace' ? 'find' : 'replace') : null,
        showReplace: () => replaceable && setMode('replace'),
        replacement,
        setReplacement,
        replace,
        replaceAll,
        options,
        setOptions: (picked: FindOptions) => {
          setOptions(picked);
          askReveal();
        },
        countWords: matchCountWords(current, found),
        hasMatches: found.matches.length > 0,
        step,
        close,
      }
    : null;

  return { bar, openFind, onKeyDownCapture, onPointerDownCapture };
}

/** Where the bar stands over the pane of `side` (`findBarRight`), measured in the diff as it's laid out now. */
function barRight(container: HTMLElement, root: ShadowRoot, side: DiffSide): number | null {
  const pane = root.querySelector(side === 'deletions' ? '[data-deletions]' : '[data-additions]');
  const frame = (container.parentElement ?? container).getBoundingClientRect();
  const paneBox = pane && paneRect(pane);
  return findBarRight(paneBox ? { start: paneBox.left, end: paneBox.right } : null, { start: frame.left, end: frame.right });
}

/**
 * Scrolls the match into view, only where it isn't already (`rowNeedsScroll`, `sidewaysScrollBy`): stepping through
 * matches on screen leaves the code still, and a long line scrolls sideways to its match. A row not drawn yet is
 * scrolled to through `scrollTo`, which unfolds a collapsed region; a match past where Pierre cut its line is shown
 * whole first (`showLineWhole`, `cutLineExpansion`), and brought into view once the line is drawn again.
 */
function bringIntoView(container: HTMLElement, side: DiffSide, match: CodeMatch, { scrollTo, showLineWhole }: Pick<CodeFindOptions, 'scrollTo' | 'showLineWhole'>): void {
  const line = { side, lineNumber: match.line };
  const row = pierreShadowRoot(container)?.querySelector(sideLineRowSelector(line));
  const cut = row && showLineWhole ? cutLineExpansion(row, match.end) : null;
  if (cut && showLineWhole) {
    showLineWhole(cut);
    requestAnimationFrame(() => bringIntoView(container, side, match, { scrollTo }));
    return;
  }
  const view = container.getBoundingClientRect();
  const rowBox = row?.getBoundingClientRect();
  if (rowNeedsScroll(rowBox ? { start: rowBox.top, end: rowBox.bottom } : null, { start: view.top, end: view.bottom })) scrollTo(container, line);
  const characters = row && rowTextRange(row, match.start, match.end)?.getBoundingClientRect();
  const pane = row?.closest('[data-code]');
  if (!characters || !(pane instanceof HTMLElement)) return;
  const paneBox = paneRect(pane);
  // The line numbers stay put at the pane's left as the code scrolls under them.
  const numbersEnd = pane.querySelector(':scope > [data-gutter]')?.getBoundingClientRect().right ?? paneBox.left;
  pane.scrollLeft += sidewaysScrollBy({ start: characters.left, end: characters.right }, { start: numbersEnd, end: paneBox.right });
}
