import { DiffHunksRenderer } from '@pierre/diffs';
import { describe, expect, it } from 'vitest';
import { lineDiff } from './lineDiff';
import type { RenderedNode } from './renderedWordMarks';

/** A line of `length` characters of code, past what Pierre highlights (`tokenizeMaxLineLength`, 1,000). */
const longLine = (length: number, tail: string) => `const data = "${'ab'.repeat(length / 2)}${tail}";`;

function textOf(node: RenderedNode): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(textOf).join('') : '';
}

/** The text of each row a diff of these texts renders on a side, highlighted as the viewer shows it. */
async function renderedLines(original: string, modified: string, side: 'deletions' | 'additions') {
  const diff = lineDiff(original, modified, 'recognizeAll', 'file.ts').meta;
  const renderer = new DiffHunksRenderer({ theme: 'pierre-light', lineDiffType: 'word', expandUnchanged: true });
  const result = await renderer.asyncRender(diff);
  return (renderer.renderCodeAST(side, result) ?? []).flatMap((column) => (column.type === 'element' ? column.children : [])).map(textOf);
}

describe('a line longer than Pierre highlights', () => {
  // Unity's serialized assets hold lines of tens of thousands of characters; a change at their end must show.
  it('shows whole on both sides, the change at its end included', async () => {
    const before = longLine(3_000, 'old');
    const after = longLine(3_000, 'new');
    const deletions = await renderedLines(`a();\n${before}\nb();\n`, `a();\n${after}\nb();\n`, 'deletions');
    const additions = await renderedLines(`a();\n${before}\nb();\n`, `a();\n${after}\nb();\n`, 'additions');
    expect(deletions).toContain(before);
    expect(additions).toContain(after);
  });

  it('shows whole when unchanged', async () => {
    const line = longLine(5_000, '');
    expect(await renderedLines(`${line}\na();\n`, `${line}\nb();\n`, 'additions')).toContain(line);
  });
});
