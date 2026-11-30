import { describe, expect, it } from 'vitest';
import type { DiffEntry } from '@shared/domain/diff';
import { fileTypesOf, searchPlan } from './searchPlan';

function entry(overrides: Partial<DiffEntry>): DiffEntry {
  return { status: 'changed', path: 'src/Player.cs', itemType: 'file', baseRevisionId: 10, revisionId: 11, repository: 'game@local', ...overrides };
}

const revisions = (plan: ReturnType<typeof searchPlan>) => plan.map(({ path, side, revision }) => `${side} ${path} ${revision.revisionId}`);

describe('searchPlan', () => {
  it('reads both versions of a changed file, the one before first', () => {
    expect(searchPlan([entry({})], 'both', [])).toEqual([
      { path: 'src/Player.cs', diskPath: 'src/Player.cs', revision: { revisionId: 10, repository: 'game@local' }, side: 'before' },
      { path: 'src/Player.cs', diskPath: 'src/Player.cs', revision: { revisionId: 11, repository: 'game@local' }, side: 'after' },
    ]);
  });

  it('reads only the side asked', () => {
    expect(revisions(searchPlan([entry({})], 'before', []))).toEqual(['before src/Player.cs 10']);
    expect(revisions(searchPlan([entry({})], 'after', []))).toEqual(['after src/Player.cs 11']);
  });

  it('reads an added file after and a deleted one before, the only version each has', () => {
    const added = entry({ status: 'added', path: 'a.cs', baseRevisionId: -1, revisionId: 5 });
    const deleted = entry({ status: 'deleted', path: 'd.cs', baseRevisionId: 6, revisionId: -1 });
    expect(revisions(searchPlan([added, deleted], 'both', []))).toEqual(['after a.cs 5', 'before d.cs 6']);
    expect(searchPlan([added, deleted], 'both', []).map((read) => read.onlyVersion)).toEqual([true, true]);
    expect(searchPlan([entry({})], 'after', [])[0]!.onlyVersion).toBeUndefined();
    expect(searchPlan([added], 'before', [])).toEqual([]);
    expect(searchPlan([deleted], 'after', [])).toEqual([]);
  });

  it("looks for a moved file's version before on the disk where it was", () => {
    const moved = entry({ status: 'moved', path: 'src/Hero.cs', oldPath: 'src/Player.cs' });
    expect(searchPlan([moved], 'both', []).map(({ side, path, diskPath }) => ({ side, path, diskPath }))).toEqual([
      { side: 'before', path: 'src/Hero.cs', diskPath: 'src/Player.cs' },
      { side: 'after', path: 'src/Hero.cs', diskPath: 'src/Hero.cs' },
    ]);
  });

  it('reads a revision on both sides once, told as the one after: a move alone, a change of permissions alone', () => {
    const moved = entry({ status: 'moved', path: 'b.cs', oldPath: 'a.cs', baseRevisionId: 7, revisionId: 7 });
    expect(revisions(searchPlan([moved], 'both', []))).toEqual(['after b.cs 7']);
    expect(revisions(searchPlan([moved], 'before', []))).toEqual(['before b.cs 7']);
  });

  it('reads no binary, folder, link or xlink: they hold no lines', () => {
    const others = (['binaryFile', 'directory', 'symlink', 'xlink'] as const).map((itemType) => entry({ itemType, path: itemType }));
    expect(searchPlan(others, 'both', [])).toEqual([]);
  });

  it('reads only the file types asked, in any case', () => {
    const files = [entry({ path: 'a/Player.CS' }), entry({ path: 'a/index.html' }), entry({ path: 'a/notes.md' })];
    expect(searchPlan(files, 'after', ['.cs', '.html']).map(({ path }) => path)).toEqual(['a/Player.CS', 'a/index.html']);
  });

  it('keeps the order of the entries asked', () => {
    const files = [entry({ path: 'z.cs' }), entry({ path: 'a.cs' })];
    expect(searchPlan(files, 'after', []).map(({ path }) => path)).toEqual(['z.cs', 'a.cs']);
  });
});

describe('fileTypesOf', () => {
  it('reads the endings typed, parted by commas, semicolons or spaces', () => {
    expect(fileTypesOf('.cs, .c;html  *.TS')).toEqual(['.cs', '.c', '.html', '.ts']);
  });

  it('is empty for nothing typed: every file', () => {
    expect(fileTypesOf('')).toEqual([]);
    expect(fileTypesOf(' , * . ')).toEqual([]);
  });

  it('keeps each type once', () => {
    expect(fileTypesOf('cs .cs *.CS')).toEqual(['.cs']);
  });
});
