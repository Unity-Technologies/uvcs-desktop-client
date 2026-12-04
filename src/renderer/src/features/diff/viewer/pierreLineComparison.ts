import { DiffModel, parseDiffFromFile, readChangedLines, type DiffModelChange, type DocumentLineChange, type DocumentLines, type FileDiffMetadata, type ModelSessionState } from '@pierre/diffs';
import { looseLineKey, type LineDiffOptions } from './lineDiff';

/**
 * Makes the diff Pierre works out while a file is typed into compare lines like the one it was given (`lineDiff`), in
 * `parseDiffOptions`. Pierre (1.7.2) re-diffs every keystroke in the `DiffModel` of its `FileDiff`'s renderer, under the
 * `parseDiffOptions` it hands it (`DiffModel.applyChange`), and:
 *
 * 1. A keystroke that keeps the line count keeps the diff's change blocks as they were when the line's text, before and
 *    after, is the text of no original line (`canRetainCanonicalBlocks`). Only `diff`'s own `ignoreWhitespace` and
 *    `stripTrailingCr` turn that shortcut off, not a comparator: a changed line typed back to its original with other
 *    indentation stayed a change. When a typed line equals an original line by the comparison but not in text
 *    (`looseLineKey`), this hands Pierre the line as it was as an original line's text, which turns the shortcut off:
 *    Pierre re-diffs the whole text under the comparison, as it does for any other keystroke.
 * 2. Text typed back to the original's shows no change (`parseSessionChangeBlocks` returns none when
 *    `findDivergenceCore` finds the texts the same), though a comparator can tell lines of the same text apart: lone
 *    CRs against LFs under Recognize all showed nothing changed until the file was saved. This re-diffs the whole text
 *    under the comparison then.
 *
 * Upstream, both shortcuts would be taken only when lines compare as their text; this goes once they are. It reaches
 * into the diff the model keeps (`diff`, public, written in place as Pierre writes it); `pierreLineComparison.test.ts`
 * and `pierreTyping.test.ts` fail when an update moves what it relies on.
 */
export function installPierreLineComparison(): void {
  if (installed) return;
  installed = true;
  const model = DiffModel.prototype;
  const applyChange = model.applyChange;
  model.applyChange = function (this: DiffModel, change: DocumentLineChange, document: DocumentLines, session: ModelSessionState = {}, ...rest: unknown[]): DiffModelChange {
    const diff = this.diff;
    const key = change.lineDelta === 0 ? looseLineKey(session.parseDiffOptions as LineDiffOptions | undefined) : undefined;
    const restore = key && !diff.isPartial ? asTypedFromOriginal(diff, key, readChangedLines(document, change)) : undefined;
    const result = (applyChange as (...args: unknown[]) => DiffModelChange).call(this, change, document, session, ...rest);
    restore?.();
    return rediffSameText(diff, session.parseDiffOptions) ? { ...result, hunksChanged: true, regionsChanged: true } : result;
  };
}

let installed = false;

/**
 * When a keystroke types a line to or from one equal to an original line by the comparison but not in text, puts an
 * original line's text in place of the line as it was, so Pierre's shortcut sees a line typed from an original line and
 * re-diffs. Returns how to put back the character count Pierre keeps from it; undefined when there's nothing to do.
 */
function asTypedFromOriginal(diff: FileDiffMetadata, key: (line: string) => string | null, typed: Map<number, string>): (() => void) | undefined {
  const original = originalLines(diff.deletionLines, key);
  const loose = (line: string | undefined): boolean => {
    if (line === undefined || original.texts.has(line)) return false;
    const compared = key(line);
    return compared !== null && original.keys.has(compared);
  };
  // The editor's empty last line, after a final line break, isn't one of the diff's lines: Pierre adds what's typed
  // there as a line of its own, which no shortcut keeps.
  const lineCount = diff.additionLines.length;
  const found = [...typed].find(([index, text]) => index < lineCount && diff.additionLines[index] !== text && (loose(diff.additionLines[index]) || loose(text)));
  // Any original line but the one typed: Pierre takes a line typed to the text it had as no change.
  const anOriginalLine = found && diff.deletionLines.find((line) => line !== found[1]);
  if (!found || anOriginalLine === undefined) return undefined;
  const [line] = found;
  const was = diff.additionLines[line] ?? '';
  // The lines may be shared with the diff the session started from: replaced, never changed.
  diff.additionLines = diff.additionLines.slice();
  diff.additionLines[line] = anOriginalLine;
  return () => {
    diff.additionCharacterCount += anOriginalLine.length - was.length;
  };
}

/**
 * When the text is the original's, yet the comparator tells some line from itself and the diff shows no change,
 * re-diffs the whole text under it. Whether the diff changed.
 */
function rediffSameText(diff: FileDiffMetadata, options: ModelSessionState['parseDiffOptions']): boolean {
  const comparator = (options as { comparator?: (left: string, right: string) => boolean } | undefined)?.comparator;
  if (!comparator || diff.isPartial) return false;
  const { deletionLines, additionLines } = diff;
  if (additionLines.length !== deletionLines.length || diff.hunks.some((hunk) => hunk.hunkContent.some((part) => part.type === 'change'))) return false;
  if (deletionLines.some((line, index) => line !== additionLines[index]) || deletionLines.every((line) => comparator(line, line))) return false;
  const text = deletionLines.join('');
  const { hunks, splitLineCount, unifiedLineCount } = parseDiffFromFile(
    { name: diff.prevName ?? diff.name, contents: text },
    { name: diff.name, contents: text, lang: diff.lang },
    options,
  );
  Object.assign(diff, { hunks, splitLineCount, unifiedLineCount });
  return true;
}

const ORIGINAL_LINES = new WeakMap<string[], { key: (line: string) => string | null; texts: Set<string>; keys: Set<string> }>();

/** The original's lines and what of them the comparison compares; the original doesn't change while typing. */
function originalLines(lines: string[], key: (line: string) => string | null): { texts: Set<string>; keys: Set<string> } {
  const known = ORIGINAL_LINES.get(lines);
  if (known?.key === key) return known;
  const keys = new Set<string>();
  for (const line of lines) {
    const compared = key(line);
    if (compared !== null) keys.add(compared);
  }
  const computed = { key, texts: new Set(lines), keys };
  ORIGINAL_LINES.set(lines, computed);
  return computed;
}
