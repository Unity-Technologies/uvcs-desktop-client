import { beforeAll, describe, expect, it } from 'vitest';
import { diskText, mixesLineBreaks, shownText } from '../../../lib/lineBreaks';
import { COMPARISON_METHODS, methodComparedUnder } from './comparisonMethod';
import { hasLineChanges, lineDiff } from './lineDiff';
import { DIFF_TEST_TEXTS } from './diffTestTexts';
import { changesOf, fileChangesOf, typedIntoPierre, warmUpPierre } from './pierreSessionFixture';

/**
 * Typing into a diff, under every comparison method and every kind of text the viewer takes: after each keystroke,
 * the diff Pierre works out (what the view colors) is the one `lineDiff` works out (what the header counts and
 * discards act on), and the rows it shows stay the diff's rows.
 */

/** The editor's lines as it shows them (lone CRs as LFs), each with its line break. */
const linesOf = (text: string): string[] => shownText(text).match(/[^\n]*\n|[^\n]+$/g) ?? [];
const withoutBreak = (line: string): string => line.replace(/\r?\n$/, '');

beforeAll(warmUpPierre);

describe('typing into a diff', () => {
  for (const [name, [original, modified]] of Object.entries(DIFF_TEST_TEXTS)) {
    for (const { value: chosen } of COMPARISON_METHODS) {
      // As the viewer compares a diff typed into: a file mixing line breaks, whatever line break ends a line.
      const method = methodComparedUnder(chosen, true, mixesLineBreaks(shownText(modified)));
      // A diff with no lines to show is typed into whole, not as a diff.
      if (!hasLineChanges(lineDiff(original, modified, method))) continue;

      it(`keeps Pierre's diff the one lineDiff works out: ${name}, ${chosen}`, async () => {
        const session = await typedIntoPierre(original, modified, method);
        let lines = linesOf(modified);
        const problems: string[] = [];
        const compare = async (what: string): Promise<void> => {
          const text = diskText(lines.join(''), modified);
          const saved = diskText(session.text(), modified);
          if (saved !== text) problems.push(`${what}: saves ${JSON.stringify(saved)}, not ${JSON.stringify(text)}`);
          const expected = changesOf(lineDiff(original, text, method).meta);
          const shown = fileChangesOf(session.diff);
          if (JSON.stringify(shown) !== JSON.stringify(expected)) problems.push(`${what}: shows ${JSON.stringify(shown)}, lineDiff has ${JSON.stringify(expected)}`);
          if (!(await session.rowsInStep())) problems.push(`${what}: the rows on screen aren't the diff's`);
        };
        const type = async (index: number, content: string): Promise<void> => {
          const own = lines[index]!;
          lines = lines.map((line, i) => (i === index ? content + own.slice(withoutBreak(own).length) : line));
          session.type(index, content);
          await compare(`line ${index + 1} typed to ${JSON.stringify(content)}`);
        };
        const replace = async (what: string, next: string[]): Promise<void> => {
          lines = next;
          session.replace(lines.join(''));
          await compare(what);
        };

        for (const index of [...new Set([0, 1, 2, 5, lines.length - 1])].filter((index) => index >= 0 && index < lines.length)) {
          const before = withoutBreak(lines[index]!);
          await type(index, `${before} `);
          await type(index, `${before} x`);
          await type(index, `${before} `);
          await type(index, before);
          await type(index, `\t${before.trimStart()}`);
          await type(index, before);
        }
        const eol = lines[0]?.endsWith('\r\n') ? '\r\n' : '\n';
        const start = lines;
        await replace('a line inserted', [...start.slice(0, 2), `new();${eol}`, ...start.slice(2)]);
        await replace('the line taken out again', start);
        await replace('a line deleted', [...start.slice(0, 3), ...start.slice(4)]);
        await replace('two lines pasted', [...start.slice(0, 1), `a();${eol}`, `b();${eol}`, ...start.slice(1)]);
        await replace('the last lines deleted', [...start.slice(0, -2), `end();${eol}`]);
        await replace('the text typed away', []);
        await replace('back to how it was', start);
        expect(problems).toEqual([]);
      });
    }
  }
});

describe('typing into a file without a final line break', () => {
  it("recolors the line typed into: the rows on screen stay the diff's", async () => {
    const session = await typedIntoPierre('a\nb\nc\nd\ne\nf', 'A\nb\nc\nd\ne\nF', 'recognizeAll');
    session.type(3, 'dx');
    expect(changesOf(session.diff)).toEqual([
      { at: 0, removed: 1, added: 1 },
      { at: 3, removed: 1, added: 1 },
      { at: 5, removed: 1, added: 1 },
    ]);
    expect(await session.rowsInStep()).toBe(true);
  });
});

