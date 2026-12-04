import { describe, expect, it } from 'vitest';
import { formatOutput, recordsIn } from './testing/cmOutput';
import { fitsCommandLine } from './commandLineLimit';
import { loadedRevisionsListingArgs, readLoadedRevision, readWorkspaceListedItem, workspaceFilesListingArgs, workspaceListingArgs } from './workspaceListing';

const parseWorkspaceListing = (output: string) => recordsIn(output, readWorkspaceListedItem);

describe('workspaceListingArgs', () => {
  it("lists a workspace folder's children with what tells each file's revision, links as themselves", () => {
    expect(workspaceListingArgs('/work/Prop')).toEqual(['ls', '/work/Prop', '--format={wkpath}\u001f{type}\u001f{revid}\u001f{hash}\u001f{size}\u001f{repspec}\u001e', '--symlink']);
  });
});

describe('parseWorkspaceListing', () => {
  it('reads the files and the revisions they were loaded from, never the folder, a checkout or a private file', () => {
    // `cm ls <folder> --format=…` of a workspace, as cm prints it (a checkout lists -1 and the disk's hash).
    const output = formatOutput(
      ['Prop - Pumpkin', 'dir', 131, 'gEUrSyJHiFSO6gIeIYyPWw==', 0, 'rep:models@local'],
      ['Prop - Pumpkin/Pumpkin.obj', 'txt', 126, 'Q9oQU4Ghx0O0blJW3KZXFQ==', 1824576, 'rep:models@local'],
      ['Prop - Pumpkin/Skin.png', 'bin', 47, 'QhaUS90+y2xuOr5Q6yL/GQ==', 705189, 'rep:3dtest/models@MyOrg@unity'],
      ['Prop - Pumpkin/Edited.mtl', 'txt', -1, 'wZNJehoGssciMOYUb/RwgA==', 4, 'rep:models@local'],
      ['Prop - Pumpkin/notes.txt', 'txt', '', '', 5, ''],
    );

    expect(parseWorkspaceListing(output)).toEqual([
      { path: 'Prop - Pumpkin/Pumpkin.obj', revision: { revisionId: 126, repository: 'models@local' }, hash: 'Q9oQU4Ghx0O0blJW3KZXFQ==', size: 1824576 },
      { path: 'Prop - Pumpkin/Skin.png', revision: { revisionId: 47, repository: '3dtest/models@MyOrg@unity' }, hash: 'QhaUS90+y2xuOr5Q6yL/GQ==', size: 705189 },
    ]);
  });

  it("reads Windows' separators as /", () => {
    const output = formatOutput(['Prop\\Pumpkin.obj', 'txt', 126, 'aGFzaA==', 3, 'rep:models@local']);
    expect(parseWorkspaceListing(output)[0]?.path).toBe('Prop/Pumpkin.obj');
  });
});

describe('workspaceFilesListingArgs', () => {
  it('lists every file in one command while the command line takes them', () => {
    expect(workspaceFilesListingArgs(['/work/a.cs', '/work/b/c.cs'])).toEqual([
      { args: ['ls', '/work/a.cs', '/work/b/c.cs', '--format={wkpath}\u001f{type}\u001f{revid}\u001f{hash}\u001f{size}\u001f{repspec}\u001e', '--symlink'], files: ['/work/a.cs', '/work/b/c.cs'] },
    ]);
  });

  it('starts another command where Windows would refuse a longer line', () => {
    const files = Array.from({ length: 2_000 }, (_, i) => `C:\\Projects\\Game\\Assets\\Scripts\\Gameplay\\File${i}.cs`);
    const commands = workspaceFilesListingArgs(files);

    expect(commands.length).toBeGreaterThan(1);
    expect(commands.every(({ args }) => fitsCommandLine(args))).toBe(true);
    expect(commands.flatMap(({ files: listed }) => listed)).toEqual(files);
  });

  it('lists nothing for no files', () => {
    expect(workspaceFilesListingArgs([])).toEqual([]);
  });
});

describe('loadedRevisionsListingArgs', () => {
  it('lists the files with the revision a checkout was loaded from, one command while the command line takes them', () => {
    expect(loadedRevisionsListingArgs(['/work/a.cs', '/work/b/c.cs'])).toEqual([
      { args: ['ls', '/work/a.cs', '/work/b/c.cs', '--format={wkpath}\u001f{type}\u001f{revid}\u001f{hash}\u001f{size}\u001f{repspec}\u001f{parentrevid}\u001e', '--symlink'], files: ['/work/a.cs', '/work/b/c.cs'] },
    ]);
  });
});

describe('readLoadedRevision', () => {
  it('reads the revision each file was loaded from: a checkout\'s is the one it was checked out from, its hash unknown', () => {
    // `cm ls <file> <file> --format=…` of pending changes, as cm prints it: a change (revid 14), a checkout (revid -1,
    // the disk's hash, parentrevid the revision loaded), a binary, an added file (no revision) and a private one.
    const output = formatOutput(
      ['Assets/GameManager.cs', 'txt', 14, 'T+bakuwZa/jpoF0Hi0qYjg==', 251, 'rep:space-racer@local', -1],
      ['Assets/Boost.cs', 'txt', -1, 'ccn2j5dW6v92/YHH87R5Aw==', 369, 'rep:space-racer@local', 42],
      ['Assets/Skin.png', 'bin', 47, 'QhaUS90+y2xuOr5Q6yL/GQ==', 705189, 'rep:space-racer@local', 12],
      ['Assets/Checkpoint.cs', 'txt', -1, '', 0, 'rep:space-racer@local', -1],
      ['Assets/GameDirector.cs', 'txt', '', '', 384, '', ''],
    );

    expect(recordsIn(output, readLoadedRevision)).toEqual([
      { file: { path: 'Assets/GameManager.cs', revision: { revisionId: 14, repository: 'space-racer@local' }, hash: 'T+bakuwZa/jpoF0Hi0qYjg==', size: 251 }, text: true, checkout: false },
      { file: { path: 'Assets/Boost.cs', revision: { revisionId: 42, repository: 'space-racer@local' }, hash: null, size: -1 }, text: true, checkout: true },
      { file: { path: 'Assets/Skin.png', revision: { revisionId: 47, repository: 'space-racer@local' }, hash: 'QhaUS90+y2xuOr5Q6yL/GQ==', size: 705189 }, text: false, checkout: false },
    ]);
  });
});
