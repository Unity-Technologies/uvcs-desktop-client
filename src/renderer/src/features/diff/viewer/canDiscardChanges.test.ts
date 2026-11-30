import { describe, expect, it } from 'vitest';
import type { ContentSource, FileContent } from '@shared/domain/content';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { canDiscardChanges, discardedFileIn } from './canDiscardChanges';

const onDisk: ContentSource = { kind: 'workspaceFile', path: 'src/a.cs' };
/** The original's content as read. */
const READ: FileContent = { text: 'a\n', isBinary: false, size: 2 };

describe('canDiscardChanges', () => {
  it('allows a workspace file against its loaded revision or its reviewed copy', () => {
    expect(canDiscardChanges({ kind: 'workspaceBase', path: 'src/a.cs' }, onDisk, READ)).toBe(true);
    expect(canDiscardChanges({ kind: 'reviewSnapshot', path: 'src/a.cs' }, onDisk, READ)).toBe(true);
  });

  it('allows a file moved on disk against the revision loaded at its old path, its own past', () => {
    expect(canDiscardChanges({ kind: 'workspaceBase', path: 'src/old.cs', of: 'src/a.cs' }, onDisk, READ)).toBe(true);
    expect(canDiscardChanges({ kind: 'workspaceBase', path: 'src/old.cs', of: 'src/b.cs' }, onDisk, READ)).toBe(false);
  });

  it('refuses an added file, and a workspace file against any other version', () => {
    expect(canDiscardChanges({ kind: 'empty' }, onDisk, READ)).toBe(false);
    expect(canDiscardChanges({ kind: 'spec', spec: 'serverpath:/src/a.cs#cs:3' }, onDisk, READ)).toBe(false);
    expect(canDiscardChanges({ kind: 'revision', revision: { revisionId: 7, repository: 'game@local' }, fileName: 'a.cs' }, onDisk, READ)).toBe(false);
    expect(canDiscardChanges({ kind: 'workspaceBase', path: 'src/b.cs' }, onDisk, READ)).toBe(false);
  });

  it('refuses diffs whose modified side is not in the workspace', () => {
    expect(canDiscardChanges({ kind: 'workspaceBase', path: 'src/a.cs' }, { kind: 'empty' }, READ)).toBe(false);
    expect(canDiscardChanges({ kind: 'revision', revision: { revisionId: 1, repository: 'game@local' }, fileName: 'a.cs' }, { kind: 'revision', revision: { revisionId: 2, repository: 'game@local' }, fileName: 'a.cs' }, READ)).toBe(false);
  });

  it("refuses a workspace file whose loaded revision was purged: going back to it would empty the file", () => {
    expect(canDiscardChanges({ kind: 'workspaceBase', path: 'src/a.cs' }, onDisk, { purged: true })).toBe(false);
  });
});

describe('discardedFileIn', () => {
  const base: ContentSource = { kind: 'workspaceBase', path: 'src/a.cs' };

  it('names the workspace file a diff discards from', () => {
    expect(discardedFileIn(workspacePlace('/wk'), base, onDisk, READ)).toEqual({ workspacePath: '/wk', path: 'src/a.cs' });
  });

  it('names none where changes are not discarded, nor in a repository explored without a workspace', () => {
    expect(discardedFileIn(workspacePlace('/wk'), { kind: 'empty' }, onDisk, READ)).toBeNull();
    expect(discardedFileIn(repositoryPlace('game@local'), base, onDisk, READ)).toBeNull();
  });
});
