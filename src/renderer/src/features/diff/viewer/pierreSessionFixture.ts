import { DiffHunksRenderer, FileDiff, type FileDiffMetadata, type HighlightedToken, type HunksRenderResult } from '@pierre/diffs';
import { TextDocument, type Position } from '@pierre/diffs/edit';
import { shownText } from '../../../lib/lineBreaks';
import type { ComparisonMethod } from './comparisonMethod';
import { lineDiff, lineDiffOptions } from './lineDiff';
import { insertingLineBreaks, installPierreLineBreaks, textToType } from './pierreLineBreaks';
import { replacementEdits } from './replacementEdit';
import { installPierreLineComparison } from './pierreLineComparison';
import { renderedWordMarks, type RenderedNode, type WordMarks } from './renderedWordMarks';
import { shownDiff, type DiffSides } from './shownDiff';

/** A change block of a diff: where it starts in the original (0-based) and how many lines it removes and adds. */
export interface Change {
  at: number;
  removed: number;
  added: number;
}

/** The diff's change blocks. A diff from an empty file starts its one change at -1 or 0 depending on who worked it out. */
export function changesOf(diff: FileDiffMetadata): Change[] {
  return diff.hunks.flatMap((hunk) => hunk.hunkContent.flatMap((part) => (part.type === 'change' ? [{ at: Math.max(0, part.deletionLineIndex), removed: part.deletions, added: part.additions }] : [])));
}

/**
 * The changes Pierre's diff shows as lines of the file. It keeps the editor's empty last line (after a final line
 * break, or the one line of an empty text) as an added line when the last change removes more lines than it adds; the
 * viewer shows that line as an unchanged empty one (`caretLineCss`).
 */
export function fileChangesOf(diff: FileDiffMetadata): Change[] {
  const lines = diff.additionLines;
  const caretLine = lines.at(-1) === '' ? lines.length : -1;
  return diff.hunks.flatMap((hunk) =>
    hunk.hunkContent.flatMap((part) => {
      if (part.type !== 'change') return [];
      const added = part.additionLineIndex + part.additions === caretLine ? part.additions - 1 : part.additions;
      return added === 0 && part.deletions === 0 ? [] : [{ at: Math.max(0, part.deletionLineIndex), removed: part.deletions, added }];
    }),
  );
}


const BOTH_SIDES: DiffSides = { original: true, modified: true };

/**
 * Renders a small diff as `typedIntoPierre` does, for a test file's `beforeAll`: Shiki loads its TypeScript grammar and
 * compiles its patterns at the first highlight, which took the file's first test up to 3.6 s on CI's Windows runner.
 */
export async function warmUpPierre(): Promise<void> {
  await typedIntoPierre('const a = 1;\n', 'const b = 2;\n', 'recognizeAll');
}

/** How `typedIntoPierre` sets up the diff; each has the viewer's usual value by default. */
interface TypedIntoPierreOptions {
  /** The text the editor's diff compares with the original (`lineDiffOptions`): the modified text by default. */
  current?: string;
  sides?: DiffSides;
  /** Names the language Pierre highlights: TypeScript by default. A `.txt` file shows as plain text: nothing to highlight, so a long one renders fast. */
  fileName?: string;
}

/**
 * For tests: Pierre's renderer as its `FileDiff` makes it, in the edit session of a diff typed into, as the viewer has
 * it (`lineDiff` of `original` and `modified`, shown by `shownDiff` and rendered) before the first keystroke. Typing
 * goes through Pierre's own `TextDocument`, the editor's document, and each change reaches the renderer as the editor
 * hands it over (`applyChange`, with the tokens of the lines it re-tokenized).
 */
export async function typedIntoPierre(
  original: string,
  modified: string,
  method: ComparisonMethod,
  { current = modified, sides = BOTH_SIDES, fileName = 'file.ts' }: TypedIntoPierreOptions = {},
) {
  installPierreLineComparison();
  installPierreLineBreaks();
  const parseDiffOptions = lineDiffOptions(original, current, method);
  const options = { parseDiffOptions, theme: 'pierre-light', lineDiffType: 'word', useTokenTransformer: true } as const;
  const component = new FileDiff(options);
  // Its own renderer, made as Pierre makes it (`getHunksRendererOptions`, which hands it `parseDiffOptions`).
  const renderer = (component as unknown as { hunksRenderer: DiffHunksRenderer }).hunksRenderer;
  const input = shownDiff(lineDiff(original, modified, method, fileName).meta, sides, original, modified, true);
  await renderer.asyncRender(input);
  renderer.renderDiff(input);
  const diff = renderer.startEditSession(input);
  const document = new TextDocument(`file:///${fileName}`, textToType(modified));
  const rowsOf = (shown: DiffHunksRenderer, result: HunksRenderResult): Rows => ({
    deletions: lineRows(shown.renderCodeAST('deletions', result)),
    additions: lineRows(shown.renderCodeAST('additions', result)),
    unified: lineRows(shown.renderCodeAST('unified', result)),
  });
  /** Applies an edit as the editor does, with the tokens of the lines it re-tokenized (none: drawn as plain text). */
  const edit = (range: { start: Position; end: Position }, newText: string, tokens?: Map<number, HighlightedToken[]>): void => {
    // Each edit an undo step of its own, as a separate action of the user's is.
    const change = document.applyEdits([{ range, newText: document.normalizeEol(newText) }], true, undefined, undefined, true);
    if (change) renderer.applyChange(change, document, tokens);
  };
  const lineRange = (index: number) => ({ start: { line: index, character: 0 }, end: { line: index, character: document.getLineLength(index) } });
  return {
    diff,
    /** The component the renderer is part of, as the editor attaches to it; it has no page to render into. */
    component,
    /** The editor's text, as it hands it to the viewer (`onEditChange`). */
    text: (): string => document.getText(),
    /** Types over line `index` (0-based) so it reads `text`, re-tokenizing it as the editor does. */
    type(index: number, text: string): void {
      edit(lineRange(index), text, new Map([[index, [[0, '', text]]]]));
    },
    /** Presses Enter at the end of line `index` (0-based), as the editor puts a line break in. */
    enterAtEnd(index: number): void {
      const end = { line: index, character: document.getLineLength(index) };
      edit({ start: end, end }, '\n', new Map([[index, [[0, '', document.getLineText(index)]]]]));
    },
    /** Types over line `index` outside the rows the editor renders (a paste that reaches past them): no tokens for it. */
    typeOutOfView(index: number, text: string): void {
      edit(lineRange(index), text);
    },
    /** Types over line `index` as the editor reports it when it re-tokenizes from there: `lines` from it on. */
    retokenize(index: number, lines: string[]): void {
      const [typed] = lines;
      if (typed === undefined) return;
      edit(lineRange(index), typed, new Map(lines.map((text, offset): [number, HighlightedToken[]] => [index + offset, [[0, '', text]]])));
    },
    /**
     * The editor's text is now `text` (lone CRs shown as LFs), put in as the viewer puts a text in (`setText`): one
     * change, an edit for each run of lines that differ, each line with its own line break.
     */
    replace(text: string): void {
      // As the viewer puts a text in (`setText`): only the runs of lines that differ, with their own line breaks.
      const edits = replacementEdits(document.getText(), shownText(text));
      if (edits.length === 0) return;
      const change = insertingLineBreaks(
        edits.map((edit) => edit.newText),
        () => document.applyEdits(edits.map(({ range, newText }) => ({ range, newText: document.normalizeEol(newText) })), true, undefined, undefined, true),
      );
      if (change) renderer.applyChange(change, document);
    },
    /** Undoes the last edit, as the editor's ⌘Z does. */
    undo(): void {
      const undone = document.undo();
      if (undone) renderer.applyChange(undone[0], document);
    },
    /**
     * Whether the rows Pierre renders for the diff typed into are the rows a renderer of its own shows for the same
     * diff: the lines, their text and their kind, side by side and unified.
     */
    async rowsInStep(): Promise<boolean> {
      const fresh = new DiffHunksRenderer(options);
      const copy = { ...diff, hunks: structuredClone(diff.hunks), deletionLines: diff.deletionLines.slice(), additionLines: diff.additionLines.slice() };
      const expected = rowsOf(fresh, await fresh.asyncRender(copy));
      const shown = rowsOf(renderer, renderer.renderDiff(diff)!);
      // The editor's empty last line, after a final line break: a row the session draws for the caret, not the diff's.
      // Pierre draws it as added after a change that removes more lines than it adds; the viewer shows it as unchanged
      // either way (`caretLineCss`).
      const caretLine = document.lineCount > 1 && document.getLineLength(document.lineCount - 1) === 0;
      const withoutCaretLine = (rows: string[]) => (caretLine && (rows.at(-1) === 'context:' || rows.at(-1) === 'change-addition:') ? rows.slice(0, -1) : rows);
      const actual = { deletions: withoutCaretLine(shown.deletions), additions: withoutCaretLine(shown.additions), unified: withoutCaretLine(shown.unified) };
      return JSON.stringify(actual) === JSON.stringify(expected);
    },
    /** The words the rows mark as changed, as they're rendered now. */
    wordMarks(): WordMarks {
      return renderedWordMarks(renderer, renderer.renderDiff(diff)!);
    },
  };
}

/** Each line row of a rendered column: its kind and its text. */
type Rows = Record<'deletions' | 'additions' | 'unified', string[]>;

function lineRows(nodes: RenderedNode[] | undefined): string[] {
  const rows: string[] = [];
  const visit = (node: RenderedNode): void => {
    if (node.type !== 'element') return;
    const type = node.properties?.['data-line-type'];
    if (type !== undefined && node.properties?.['data-line'] !== undefined) rows.push(`${String(type)}:${textOf(node)}`);
    else node.children.forEach(visit);
  };
  nodes?.forEach(visit);
  return rows;
}

function textOf(node: RenderedNode): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(textOf).join('') : '';
}
