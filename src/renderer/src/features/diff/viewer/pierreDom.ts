import type { LineExpansion } from '@pierre/diffs';
import type { RowUnderPointer } from './lineActions';
import type { ChangedLine, DiffSide } from './changeBlocks';
import type { TextPosition, TextSpan } from './textSpans';

/**
 * Where the viewer finds what Pierre renders. Pierre draws a diff (or a whole file) inside the shadow root of a
 * `diffs-container` element, one row per line in each column: a number cell (`data-column-number`) and a content row
 * (`data-line`), both with the line's type (`data-line-type`: `change-addition`, `change-deletion`, `context`...).
 * Everything the viewer styles, measures or hovers there goes through these, so a Pierre update that renames them is
 * fixed in one place.
 */

/** The shadow root of the diff inside `container` (the viewer's scrolling element); none before it renders. */
export function pierreShadowRoot(container: Element | null | undefined): ShadowRoot | null {
  return container?.querySelector('diffs-container')?.shadowRoot ?? null;
}

/**
 * The box of a pane of the diff (`data-code`: one side, side by side, or the unified column). Wrapping lines, Pierre lays
 * both panes out as one grid and a pane has no box of its own (`display: contents`): its code column, the last of its
 * own, ends where it does.
 */
export function paneRect(pane: Element): DOMRect {
  const rect = pane.getBoundingClientRect();
  return rect.width > 0 ? rect : (pane.querySelector(':scope > [data-content]')?.getBoundingClientRect() ?? rect);
}

/** Whether the text of the diff inside `container` is being typed into: the caret is in Pierre's editor. */
export function isTypingIn(container: Element | null | undefined): boolean {
  const focused = pierreShadowRoot(container)?.activeElement;
  return focused instanceof HTMLElement && focused.isContentEditable;
}

/**
 * Whether a key was pressed in a field of the app's own over the code (a review comment written by a line, which Pierre
 * shows among its rows): its keys are its own, never the code's. Pierre's own content is in its shadow root, so its
 * keys come from its host (`diffs-container`).
 */
export function typedOutsideCode(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement) || target.tagName === 'DIFFS-CONTAINER') return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Whether the editor in `container` has focus: its text is being typed into. */
export function editorHasFocusIn(container: Element | null | undefined): boolean {
  const focused = pierreShadowRoot(container)?.activeElement;
  return focused instanceof HTMLElement && focused.isContentEditable;
}

/** The `data-line-type` of a changed line's rows. */
export function changedLineType({ side }: Pick<ChangedLine, 'side'>): 'change-addition' | 'change-deletion' {
  return side === 'deletions' ? 'change-deletion' : 'change-addition';
}

/** Selects a changed line's content row. */
export function lineRowSelector(line: ChangedLine): string {
  return `[data-line-type="${changedLineType(line)}"][data-line="${line.lineNumber}"]`;
}

/**
 * Selects the content row of any line of a side, unchanged lines too (`lineRowSelector` selects changed lines only).
 * Side by side, a side's rows are in its pane (`data-deletions`, `data-additions`), numbered as that side numbers them.
 * Unified (`data-unified`), an unchanged line shows once, numbered as the newer side numbers it (`data-line`), the older
 * side's number beside it (`data-alt-line`); its type is `context`, or `context-expanded` once unfolded. A whole file
 * Pierre shows alone (its `File`: a merge's hand-editing, a diff's whole-file editor) is `data-file`, the newer side.
 */
export function sideLineRowSelector({ side, lineNumber }: ChangedLine): string {
  const line = `[data-line="${lineNumber}"][data-line-type]`;
  if (side === 'additions') return `[data-additions] ${line}, [data-unified] ${line}:not([data-line-type="change-deletion"]), [data-file] ${line}`;
  return `[data-deletions] ${line}, [data-unified] ${line}[data-line-type="change-deletion"], [data-unified] [data-line-type^="context"][data-alt-line="${lineNumber}"]`;
}

/** Selects a changed line's number cell. */
export function numberCellSelector(line: ChangedLine): string {
  return `[data-line-type="${changedLineType(line)}"][data-column-number="${line.lineNumber}"]`;
}

/**
 * Moves Pierre's gutter button slot (`data-gutter-utility-slot`, one for the whole diff) into a hovered line's number
 * cell. Pierre keeps it on the last picked line while lines are picked; the button of a line hovered outside the pick
 * goes on that line instead. Returns the slot, to find it again once Pierre took it out of the tree.
 */
export function moveGutterUtilityTo(numberCell: HTMLElement, knownSlot: Element | null): Element | null {
  const slot = (numberCell.getRootNode() as ParentNode).querySelector('[data-gutter-utility-slot]') ?? knownSlot;
  if (slot && slot.parentElement !== numberCell) numberCell.append(slot);
  return slot;
}

/**
 * For a button in the diff's gutter: the diff picks or selects the line pressed in its gutter, and pressing the button
 * isn't that. Native, since the diff listens in its shadow root, before React sees the event.
 */
export function keepPointerDownToItself(button: HTMLButtonElement | null): (() => void) | undefined {
  if (!button) return undefined;
  const stop = (event: PointerEvent): void => event.stopPropagation();
  button.addEventListener('pointerdown', stop);
  return () => button.removeEventListener('pointerdown', stop);
}

/** The pointer events Pierre's diff listens to on its code (`pre`): hovering a row, picking lines, clicking one. */
const CODE_POINTER_EVENTS = ['pointerdown', 'pointermove', 'click'] as const;

/**
 * For a diff shown inside a comment on another diff's code (a suggested change in a thread in the code): the events on
 * its rows would reach the code around it, whose Pierre reads the first row in their path as the line under the
 * pointer (to hover it, put its gutter button there, pick it), and that row is the comment's diff's own. They stay in
 * the comment's diff, which handles them first, in its shadow root. Native, as Pierre listens before React sees them.
 */
export function keepCodePointerToItself(element: HTMLElement | null): (() => void) | undefined {
  if (!element) return undefined;
  const stop = (event: Event): void => event.stopPropagation();
  for (const type of CODE_POINTER_EVENTS) element.addEventListener(type, stop);
  return () => {
    for (const type of CODE_POINTER_EVENTS) element.removeEventListener(type, stop);
  };
}

/**
 * Hovers what is under a still pointer anew, as if it had moved: Pierre only follows the pointer, so lines sliding
 * under it (after a discard) would stay unhovered. It's told the pointer left first, as the line it knew may be gone
 * or another.
 */
export function hoverUnderPointer(container: HTMLElement | null, at: { x: number; y: number } | null): void {
  const root = pierreShadowRoot(container);
  if (!root || !at) return;
  for (const pre of root.querySelectorAll('pre')) pre.dispatchEvent(new window.PointerEvent('pointerleave', { pointerType: 'mouse' }));
  root.elementFromPoint(at.x, at.y)?.dispatchEvent(new window.PointerEvent('pointermove', { pointerType: 'mouse', clientX: at.x, clientY: at.y, bubbles: true, composed: true }));
}

/**
 * Where in the modified text a point is: the one-based line of the row under it (in the modified column, or a unified
 * row the modified text has) and the character the caret would go before; null over anything else. Pierre puts each
 * line's text in its row's text nodes, in order, whatever spans wrap them.
 */
export function modifiedTextPositionAt(container: Element | null, at: { x: number; y: number }): { lineNumber: number; character: number } | null {
  const root = pierreShadowRoot(container);
  const row = root?.elementFromPoint(at.x, at.y)?.closest('[data-line]');
  if (!root || !row || row.getAttribute('data-line-type') === 'change-deletion' || row.closest('[data-deletions]')) return null;
  const lineNumber = Number(row.getAttribute('data-line'));
  if (!Number.isInteger(lineNumber) || lineNumber < 1) return null;
  return { lineNumber, character: characterAt(root, row, at) };
}

/** How many characters of `row`'s text come before the caret position at a point (0 when the browser can't say). */
function characterAt(root: ShadowRoot, row: Element, at: { x: number; y: number }): number {
  const position = document.caretPositionFromPoint?.(at.x, at.y, { shadowRoots: [root] });
  if (!position || !row.contains(position.offsetNode)) return 0;
  let character = 0;
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node === position.offsetNode) return character + position.offset;
    character += node.textContent?.length ?? 0;
  }
  return 0;
}

/**
 * The range of `row`'s text from character `start` to `end` (not included), across whatever spans Pierre wraps its
 * tokens in; null when the row's text is shorter.
 */
export function rowTextRange(row: Element, start: number, end: number): Range | null {
  const range = document.createRange();
  let offset = 0;
  let started = false;
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (!started && start < offset + length) {
      range.setStart(node, start - offset);
      started = true;
    }
    if (started && end <= offset + length) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset += length;
  }
  return null;
}

/**
 * What shows `row`'s line whole when Pierre cut it before character `end`: a read-only line past
 * `tokenizeMaxLineLength` (1,000 characters) shows its start and a "Show full line" button (`data-expand-line`), which
 * names the line on each side it expands (an unchanged line in a unified diff is both), as `FileDiff.expandLine` takes
 * them. Null when the row shows its line up to `end`. The button holds only an icon: the row's text is what it shows.
 */
export function cutLineExpansion(row: Element, end: number): LineExpansion | null {
  const button = row.querySelector('[data-expand-line]');
  if (!button || (row.textContent ?? '').length >= end) return null;
  const lineNumber = (name: string): number | undefined => {
    const value = button.getAttribute(name);
    return value === null ? undefined : Number(value);
  };
  return { additionLineNumber: lineNumber('data-addition-line-number'), deletionLineNumber: lineNumber('data-deletion-line-number') };
}

/**
 * The row a pointer event is on, as Pierre marks it (`lineUnderPointer` reads it): the line number of its number cell
 * (`data-column-number`) or code (`data-line`), its type, and side by side the pane it's in. Null off a row, and over
 * a row of a diff shown in a comment on the code (a suggested change in a thread): its rows come first in the event's
 * path, inside a `diffs-container` of its own, but they're its lines, not the code's.
 */
export function rowUnderPointer(path: readonly EventTarget[]): RowUnderPointer | null {
  const index = path.findIndex((target) => target instanceof HTMLElement && (target.hasAttribute('data-column-number') || target.hasAttribute('data-line')));
  if (index === -1) return null;
  const diffsAround = path.slice(index).filter((target) => target instanceof HTMLElement && target.tagName.toLowerCase() === 'diffs-container').length;
  return diffsAround > 1 ? null : rowOf(path[index] as HTMLElement);
}

/** Text selected in the page, in a diff or a file Pierre renders (not typed into: the editor has its own selections). */
export interface PageTextSelection {
  /** What the selection holds, as the page puts it on the clipboard. */
  text: string;
  /** Where it is in its side's text, when it starts and ends on rows of one side; null across sides (unified) or off rows. */
  place: { side: DiffSide; span: TextSpan } | null;
}

/**
 * The text selected in the diff inside `container`, read from the page (Chromium's `ShadowRoot.getSelection`: the
 * document's selection only names the shadow host): each end's row gives its line (`data-line`, one-based) and side,
 * and the characters before it in the row its character, Pierre putting each line's text in its row's text nodes, in
 * order. Text selected in what the app shows among Pierre's rows (a review comment: the host's own children, slotted
 * into its shadow root) is in the document, not the shadow root, and is no line of code: it has no place. Null when
 * nothing is selected there.
 */
export function pageTextSelection(container: Element | null): PageTextSelection | null {
  const host = container?.querySelector('diffs-container');
  const root = host?.shadowRoot as (ShadowRoot & { getSelection?: () => Selection | null }) | null | undefined;
  const selection = root?.getSelection?.();
  if (!host || !root) return null;
  // Chromium's shadow root reports a selection outside it as collapsed, with no nodes.
  if (!selection || selection.isCollapsed || !selection.anchorNode || !root.contains(selection.anchorNode)) return slottedTextSelection(host);
  const text = selection.toString();
  if (!text) return null;
  const anchor = rowPoint(selection.anchorNode, selection.anchorOffset);
  const focus = selection.focusNode && rowPoint(selection.focusNode, selection.focusOffset);
  const place = anchor && focus && anchor.side === focus.side ? { side: anchor.side, span: { start: anchor.position, end: focus.position } } : null;
  return { text, place };
}

/** Text selected in the host's own children (a review comment), which the document's selection holds. */
function slottedTextSelection(host: Element): PageTextSelection | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || !selection.anchorNode || !host.contains(selection.anchorNode)) return null;
  const text = selection.toString();
  return text ? { text, place: null } : null;
}

/** The side, line and character a selection's end is at, in a row of code; null off rows (a line number, a gap). */
function rowPoint(node: Node, offset: number): { side: DiffSide; position: TextPosition } | null {
  const element = node instanceof Element ? node : node.parentElement;
  const row = element?.closest('[data-line]');
  const lineNumber = Number(row?.getAttribute('data-line'));
  if (!row || !Number.isInteger(lineNumber) || lineNumber < 1) return null;
  const before = document.createRange();
  before.setStart(row, 0);
  before.setEnd(node, offset);
  const { pane, lineType } = rowOf(row);
  const side: DiffSide = pane ?? (lineType === 'change-deletion' ? 'deletions' : 'additions');
  return { side, position: { line: lineNumber - 1, character: before.toString().length } };
}

/** What a row (a line's number cell or code) says of its line, as Pierre marks it. */
function rowOf(row: Element): RowUnderPointer {
  const pane = row.closest('[data-deletions], [data-additions]');
  return {
    lineNumber: Number(row.getAttribute('data-column-number') ?? row.getAttribute('data-line')),
    lineType: row.getAttribute('data-line-type'),
    pane: pane ? (pane.hasAttribute('data-deletions') ? 'deletions' : 'additions') : null,
  };
}
