import { describe, expect, it } from 'vitest';
import { fitBranchName, shownBranchName, summaryOf } from './fitText';

/** A context whose every character is 1px wide, in a font of its own so the cache never answers for another test. */
function context(font: string): CanvasRenderingContext2D {
  return { font, measureText: (text: string) => ({ width: Array.from(text).length }) } as unknown as CanvasRenderingContext2D;
}

describe('fitBranchName', () => {
  it('keeps a name that fits whole', () => {
    expect(fitBranchName(context('fits'), '/main/task', 20)).toBe('/main/task');
  });

  it('drops parent branches from the middle so the leaf stays whole', () => {
    expect(fitBranchName(context('parents'), '/main/child-br-cr-sample/empty-branch2/child_1/subtask', 24)).toBe('/main/…/child_1/subtask');
  });

  it('fills the room parents leave with the end of the last one dropped', () => {
    expect(fitBranchName(context('filled'), '/main/child-br-cr-sample/empty-branch2/child_1/subtask', 28)).toBe('/main/…anch2/child_1/subtask');
  });

  it('cuts a long parent branch in its middle rather than dropping it', () => {
    expect(fitBranchName(context('long parent'), '/main/child-br-cr-sample/subtask', 24)).toBe('/main/child…mple/subtask');
  });

  it('cuts a leaf too wide on its own in its middle, after a hint that it has parents', () => {
    const fitted = fitBranchName(context('leaf'), '/main/rendering-pipeline-integration-with-asset-bundles', 24);
    expect(fitted).toBe('…/rendering-p…et-bundles');
  });
});

describe('summaryOf', () => {
  it("takes a comment's first line as its summary", () => {
    expect(summaryOf('Snappier steering\n\nTuned the curve.')).toBe('Snappier steering');
    expect(summaryOf('')).toBe('');
  });

  it('skips the blank lines a comment starts with, and reads CRLF as a line end', () => {
    expect(summaryOf('\n  \nFix crash on load\nDetails')).toBe('Fix crash on load');
    expect(summaryOf('Fix crash\r\nDetails')).toBe('Fix crash');
  });
});

describe('shownBranchName', () => {
  it('shows the whole name while full names are on', () => {
    expect(shownBranchName('/main/sprint/task-12', true)).toBe('/main/sprint/task-12');
  });

  it('shows only the leaf while they are off, keeping a top-level branch whole', () => {
    expect(shownBranchName('/main/sprint/task-12', false)).toBe('task-12');
    expect(shownBranchName('/main/tâche-ñ', false)).toBe('tâche-ñ');
    expect(shownBranchName('/main', false)).toBe('/main');
  });
});
