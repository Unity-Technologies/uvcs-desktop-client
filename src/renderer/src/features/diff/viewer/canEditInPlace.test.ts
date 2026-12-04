import { describe, expect, it } from 'vitest';
import type { ContentSource } from '@shared/domain/content';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { canEditInPlace, editedFileIn, readOnlyReason } from './canEditInPlace';
import { LONGEST_DRAWN_LINE, LONGEST_EDITED_LINE } from './longLines';

const onDisk: ContentSource = { kind: 'workspaceFile', path: 'src/a.cs' };

describe('canEditInPlace', () => {
  it('edits a workspace file against its loaded revision, its reviewed copy, or nothing (added)', () => {
    expect(canEditInPlace({ kind: 'workspaceBase', path: 'src/a.cs' }, onDisk)).toBe(true);
    expect(canEditInPlace({ kind: 'reviewSnapshot', path: 'src/a.cs' }, onDisk)).toBe(true);
    expect(canEditInPlace({ kind: 'empty' }, onDisk)).toBe(true);
  });

  it('edits a file moved on disk against the revision loaded at its old path, its own past', () => {
    expect(canEditInPlace({ kind: 'workspaceBase', path: 'src/old.cs', of: 'src/a.cs' }, onDisk)).toBe(true);
    expect(canEditInPlace({ kind: 'workspaceBase', path: 'src/old.cs', of: 'src/b.cs' }, onDisk)).toBe(false);
  });

  it('keeps read-only a workspace file shown against another version, as merges and conflicts do', () => {
    expect(canEditInPlace({ kind: 'revision', revision: { revisionId: 7, repository: 'game@local' }, fileName: 'a.cs' }, onDisk)).toBe(false);
    expect(canEditInPlace({ kind: 'spec', spec: 'serverpath:/src/a.cs#cs:3' }, onDisk)).toBe(false);
    expect(canEditInPlace({ kind: 'workspaceBase', path: 'src/b.cs' }, onDisk)).toBe(false);
  });

  it('keeps read-only diffs whose modified side is not in the workspace', () => {
    expect(canEditInPlace({ kind: 'workspaceBase', path: 'src/a.cs' }, { kind: 'empty' })).toBe(false);
    expect(canEditInPlace({ kind: 'revision', revision: { revisionId: 1, repository: 'game@local' }, fileName: 'a.cs' }, { kind: 'revision', revision: { revisionId: 2, repository: 'game@local' }, fileName: 'a.cs' })).toBe(false);
  });
});

describe('editedFileIn', () => {
  it('names the workspace file a diff types into, an added one too', () => {
    expect(editedFileIn(workspacePlace('/wk'), { kind: 'workspaceBase', path: 'src/a.cs' }, onDisk)).toEqual({ workspacePath: '/wk', path: 'src/a.cs' });
    expect(editedFileIn(workspacePlace('/wk'), { kind: 'empty' }, onDisk)).toEqual({ workspacePath: '/wk', path: 'src/a.cs' });
  });

  it('names none for a read-only diff, nor in a repository explored without a workspace', () => {
    expect(editedFileIn(workspacePlace('/wk'), { kind: 'spec', spec: 'serverpath:/src/a.cs#cs:3' }, onDisk)).toBeNull();
    expect(editedFileIn(repositoryPlace('game@local'), { kind: 'empty' }, onDisk)).toBeNull();
  });
});

describe('readOnlyReason', () => {
  const minified = 'var a=b;'.repeat(LONGEST_DRAWN_LINE / 4);
  const texts = (original: string, modified: string) => ({ original, modified });

  it('types into a file that can be edited in place', () => {
    expect(readOnlyReason(texts('const a = 1;\n', 'const a = 2;\n'), 'recognizeAll', false)).toBeNull();
  });

  it('keeps read-only a file with a line too long to draw unwrapped, on either side: typing there froze the window', () => {
    expect(readOnlyReason(texts('', minified), 'recognizeAll', false)).toBe('lineTooLong');
    expect(readOnlyReason(texts(minified, 'short\n'), 'recognizeAll', true)).toBe('lineTooLong');
  });

  it(`keeps read-only a file with a line longer than ${LONGEST_EDITED_LINE} characters: typing into it wrapped took seconds a key`, () => {
    expect(readOnlyReason(texts('', 'x'.repeat(LONGEST_EDITED_LINE + 1)), 'recognizeAll', false)).toBe('lineTooLong');
    expect(readOnlyReason(texts('', 'x'.repeat(LONGEST_EDITED_LINE)), 'recognizeAll', false)).toBeNull();
  });

  it("keeps read-only a file mixing CRLF and LF while line endings count: Pierre's editor keeps one", () => {
    const mixed = 'a\r\nb\nc\r\n';
    expect(readOnlyReason(texts('a\r\nb\r\nc\r\n', mixed), 'recognizeAll', false)).toBe('mixedLineBreaks');
    expect(readOnlyReason(texts('', mixed), 'ignoreWhitespace', false)).toBe('mixedLineBreaks');
    expect(readOnlyReason(texts('', mixed), 'ignoreEol', false)).toBeNull();
    expect(readOnlyReason(texts('', mixed), 'ignoreEolAndWhitespace', false)).toBeNull();
  });

  it('types into a file of lone CRs mixed with LFs, which shows with LFs only, and one whose original alone mixes', () => {
    expect(readOnlyReason(texts('', 'a\rb\nc\r'), 'recognizeAll', false)).toBeNull();
    expect(readOnlyReason(texts('a\r\nb\n', 'a\nb\n'), 'recognizeAll', false)).toBeNull();
  });

  it('keeps read-only a file of lone CRs mixed with CRLFs: shown with LFs, it mixes LF and CRLF', () => {
    expect(readOnlyReason(texts('', 'a\rb\r\n'), 'recognizeAll', false)).toBe('mixedLineBreaks');
  });

  it('never takes the editor away from unsaved edits, the method changed meanwhile', () => {
    expect(readOnlyReason(texts('', 'a\r\nb\n'), 'recognizeAll', true)).toBeNull();
  });
});
