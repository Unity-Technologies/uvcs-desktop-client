import { DiffHunksRenderer, type FileDiffMetadata } from '@pierre/diffs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lineDiff } from './lineDiff';
import { renderedWordMarks } from './renderedWordMarks';

/**
 * A diff shown as plain text (a "Large file", or a text file of any size), as the viewer renders it on the main thread
 * (`tokenizeMaxLength` 0, as `syntaxHighlighting` 'off'): rendered once, whatever is scrolled into view, its changed
 * words marked however long the file.
 */

const text = (lines: number, changed: (index: number) => boolean) =>
  Array.from({ length: lines }, (_, index) => (changed(index) ? `alpha gamma ${index}\n` : `alpha beta ${index}\n`)).join('');

/** A diff of `lines` lines whose lines at `changed` read "gamma" where they read "beta". */
const diffOf = (lines: number, changed: (index: number) => boolean, fileName = 'file.ts') =>
  lineDiff(text(lines, () => false), text(lines, changed), 'recognizeAll', fileName).meta;

const OPTIONS = { theme: 'pierre-light', lineDiffType: 'word', tokenizeMaxLength: 0, expandUnchanged: true } as const;

async function rendered(diff: FileDiffMetadata, options: object = OPTIONS) {
  const renderer = new DiffHunksRenderer(options);
  await renderer.asyncRender(diff);
  return renderer;
}

/** Counts how often the renderer renders a whole diff's text, the work scrolling must not repeat. */
const countRenders = () => vi.spyOn(DiffHunksRenderer.prototype as unknown as { renderDiffWithHighlighter: () => unknown }, 'renderDiffWithHighlighter');

afterEach(() => vi.restoreAllMocks());

describe('a diff shown as plain text', () => {
  it('renders its text once for all the rows scrolled into view', async () => {
    const diff = diffOf(3_000, (index) => index % 10 === 0);
    const renderer = await rendered(diff);
    renderer.renderDiff(diff);
    const renders = countRenders();
    for (const startingLine of [0, 500, 1_200, 2_900]) {
      expect(renderer.renderDiff(diff, { startingLine, totalLines: 50, bufferBefore: 0, bufferAfter: 0 })).toBeDefined();
    }
    expect(renders).not.toHaveBeenCalled();
  });

  it('shows the rows scrolled to as rendering them anew does', async () => {
    const diff = diffOf(3_000, (index) => index % 10 === 0);
    const range = { startingLine: 1_000, totalLines: 20, bufferBefore: 0, bufferAfter: 0 };
    const scrolled = await rendered(diff);
    scrolled.renderDiff(diff);
    const kept = scrolled.renderCodeAST('additions', scrolled.renderDiff(diff, range)!);
    const fresh = await rendered(diff);
    expect(kept).toEqual(fresh.renderCodeAST('additions', fresh.renderDiff(diff, range)!));
  });

  it('renders anew for another diff', async () => {
    const diff = diffOf(3_000, (index) => index === 5);
    const renderer = await rendered(diff);
    renderer.renderDiff(diff);
    const other = diffOf(100, (index) => index === 7);
    const renders = countRenders();
    renderer.renderDiff(other);
    expect(renders).toHaveBeenCalledTimes(1);
    expect(renderedWordMarks(renderer, renderer.renderDiff(other)!)).toEqual({ deletions: ['beta'], additions: ['gamma'] });
  });

  it('marks the words that changed past 1,000 lines', async () => {
    const diff = diffOf(1_500, (index) => index === 750);
    const renderer = await rendered(diff);
    expect(renderedWordMarks(renderer, renderer.renderDiff(diff)!)).toEqual({ deletions: ['beta'], additions: ['gamma'] });
  });

  it('marks them in a long text file, which is plain text whatever its size', async () => {
    const diff = diffOf(3_000, (index) => index === 10, 'notes.txt');
    const renderer = await rendered(diff, { theme: 'pierre-light', lineDiffType: 'word', expandUnchanged: true });
    expect(renderedWordMarks(renderer, renderer.renderDiff(diff)!)).toEqual({ deletions: ['beta'], additions: ['gamma'] });
  });

  it('marks every pair of changed lines, past a thousand of them', async () => {
    const diff = diffOf(3_000, (index) => index < 1_200);
    const renderer = await rendered(diff);
    expect(renderedWordMarks(renderer, renderer.renderDiff(diff)!).additions).toHaveLength(1_200);
  });

  it('marks the words of the rows in view', async () => {
    const diff = diffOf(10_000, (index) => index === 5_000);
    const renderer = await rendered(diff);
    renderer.renderDiff(diff);
    const rows = renderer.renderDiff(diff, { startingLine: 4_990, totalLines: 20, bufferBefore: 0, bufferAfter: 0 })!;
    expect(renderedWordMarks(renderer, rows)).toEqual({ deletions: ['beta'], additions: ['gamma'] });
  });

  it('leaves the diff as it was after rendering it', async () => {
    const diff = diffOf(3_000, (index) => index === 10);
    const before = structuredClone(diff);
    (await rendered(diff)).renderDiff(diff);
    expect(diff).toEqual(before);
  });
});
