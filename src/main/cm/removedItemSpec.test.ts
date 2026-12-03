import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fitsCommandLine } from './commandLineLimit';
import { formatOutput, recordsIn } from './testing/cmOutput';
import { readRemovedItemInfo, removedItemArgs, removedItemsArgs, removedItemSpec, removedItemSpecs } from './removedItemSpec';

/** `cm fileinfo <folder> <item> --format=…` (`removedItemArgs`) as cm prints it: the folder, then the removed item. */
const told = (folder: (string | number)[], item: (string | number)[]) => recordsIn(formatOutput(folder, item), readRemovedItemInfo);

/** A removed item as cm prints it: no repository of its own, and the changeset of its loaded revision. */
const removed = (changeset: number | string = 7): (string | number)[] => ['/ignored', '/ignored', 'False', '', changeset, 'txt'];

describe('removedItemArgs', () => {
  it('asks about the removed item after its folder, as records', () => {
    const item = join('/work', 'src', 'a.ts');
    expect(removedItemArgs(item)).toEqual(['fileinfo', join('/work', 'src'), item, '--format={RelativePath}\u001f{ServerPath}\u001f{IsXlink}\u001f{RepSpec}\u001f{RevisionChangeset}\u001f{Type}\u001e']);
  });
});

describe('removedItemSpec', () => {
  it('points at the loaded changeset of an item at the workspace root', () => {
    expect(removedItemSpec(told(['/', '/', 'False', 'game@local', 11, 'dir'], removed()), 'a.txt')).toBe('serverpath:/a.txt#cs:7@game@local');
  });

  it('keeps the folder path of a nested item', () => {
    expect(removedItemSpec(told(['/src/core', '/src/core', 'False', 'game@local', 11, 'dir'], removed()), 'a.ts')).toBe('serverpath:/src/core/a.ts#cs:7@game@local');
  });

  it('looks for a direct child of an xlink at the root of the xlinked repository', () => {
    expect(removedItemSpec(told(['/lib', '/lib', 'True', 'lib@local', 4, 'dir'], removed()), 'inner.txt')).toBe('serverpath:/inner.txt#cs:7@lib@local');
  });

  it('uses the path in the xlinked repository for folders under an xlink', () => {
    expect(removedItemSpec(told(['/lib/sub', '/sub', 'False', 'lib@local', 4, 'dir'], removed()), 'x.txt')).toBe('serverpath:/sub/x.txt#cs:7@lib@local');
  });

  it('keeps Unicode and control characters in the names, which cm fileinfo --xml could not print', () => {
    expect(removedItemSpec(told(['/ñandú\u0010', '/ñandú\u0010', 'False', 'juego@local', 2, 'dir'], removed(3)), '日本.txt')).toBe('serverpath:/ñandú\u0010/日本.txt#cs:3@juego@local');
  });

  it('reads the records Windows prints, their lines ended with CRLF', () => {
    const windows = formatOutput(['\\src', '/src', 'False', 'game@local', 11, 'dir'], ['\\src\\a.ts', '/src/a.ts', 'False', '', 5, 'txt']).replaceAll('\n', '\r\n');
    expect(removedItemSpec(recordsIn(windows, readRemovedItemInfo), 'a.ts')).toBe('serverpath:/src/a.ts#cs:5@game@local');
  });

  it('has no spec for an item without a loaded revision, instead of one at changeset -1', () => {
    expect(removedItemSpec(told(['/src', '/src', 'False', 'game@local', 11, 'dir'], removed(-1)), 'f5.txt')).toBeNull();
    expect(removedItemSpec(told(['/src', '/src', 'False', 'game@local', 11, 'dir'], removed('')), 'f5.txt')).toBeNull();
  });

  it("refuses a folder's name holding the record separator, which splits its record, instead of naming a wrong revision", () => {
    const split = recordsIn(formatOutput(['/odd\u001edocs', '/odd\u001edocs', 'False', 'game@local', 4, 'dir'], removed(3)), readRemovedItemInfo);
    expect(() => removedItemSpec(split, 'a.txt')).toThrow("A name in this file's path holds a control character the app can't read.");
  });

  it('fails when cm told nothing of the item', () => {
    const folderOnly = recordsIn(formatOutput(['/src', '/src', 'False', 'game@local', 11, 'dir']), readRemovedItemInfo);
    expect(() => removedItemSpec(folderOnly, 'a.ts')).toThrow('cm fileinfo returned no information for the removed item.');
  });
});

describe('removedItemsArgs', () => {
  it('asks about each removed item and its folder in one command, as records', () => {
    expect(removedItemsArgs('/work', ['README.md', 'src/a.ts'], 'linux')).toEqual([
      ['fileinfo', '/work', '/work/README.md', '/work/src', '/work/src/a.ts', '--format={RelativePath}\u001f{ServerPath}\u001f{IsXlink}\u001f{RepSpec}\u001f{RevisionChangeset}\u001f{Type}\u001e'],
    ]);
  });
});

describe('removedItemsArgs, many items', () => {
  it('asks about each folder once, before the first of its removed items', () => {
    const [args] = removedItemsArgs('/work', ['src/a.ts', 'src/b.ts', 'c.ts'], 'linux');
    expect(args!.slice(1, -1)).toEqual(['/work/src', '/work/src/a.ts', '/work/src/b.ts', '/work', '/work/c.ts']);
  });

  it('starts another command where Windows would refuse a longer line, each with the folders its items need', () => {
    const paths = Array.from({ length: 2_000 }, (_, i) => `Assets/Scripts/Gameplay/File${i}.cs`);
    const commands = removedItemsArgs('C:\\Projects\\Game', paths, 'win32');

    expect(commands.length).toBeGreaterThan(1);
    expect(commands.every((args) => fitsCommandLine(args))).toBe(true);
    expect(commands.flatMap((args) => args.slice(1, -1)).filter((path) => path.endsWith('.cs'))).toEqual(paths.map((path) => `C:\\Projects\\Game\\${path.replaceAll('/', '\\')}`));
    expect(commands.every((args) => args[1] === 'C:\\Projects\\Game\\Assets\\Scripts\\Gameplay')).toBe(true);
  });
});

describe('removedItemSpecs', () => {
  // `cm fileinfo <folder> <item> … --format=…` of two removed files, as cm prints it: the item's own repository is empty.
  const output = formatOutput(
    ['/', '/', 'False', 'game@local', 11, 'dir'],
    ['/README.md', '/README.md', 'False', '', 2, 'txt'],
    ['/lib', '/lib', 'True', 'lib@local', 4, 'dir'],
    ['/lib/logo.png', '/logo.png', 'False', '', 3, 'bin'],
    ['/src', '/src', 'False', 'game@local', 11, 'dir'],
    ['/src/new.ts', '/src/new.ts', 'False', '', -1, 'txt'],
  );

  it('names the loaded revision of each removed file by its folder, as removedItemSpec does, and whether it is text', () => {
    // logo.png is listed as binary (`bin`): its revision is named, told not text, so it's never downloaded to search.
    expect(removedItemSpecs(recordsIn(output, readRemovedItemInfo), ['README.md', 'lib/logo.png', 'src/new.ts'])).toEqual(
      new Map([
        ['README.md', { spec: 'serverpath:/README.md#cs:2@game@local', repository: 'game@local', text: true }],
        ['lib/logo.png', { spec: 'serverpath:/logo.png#cs:3@lib@local', repository: 'lib@local', text: false }],
      ]),
    );
  });

  it("reads Windows' separators as /", () => {
    const windows = formatOutput(['\\src', '/src', 'False', 'game@local', 11, 'dir'], ['\\src\\a.ts', '/src/a.ts', 'False', '', 5, 'txt']);
    expect(removedItemSpecs(recordsIn(windows, readRemovedItemInfo), ['src/a.ts']).get('src/a.ts')?.spec).toBe('serverpath:/src/a.ts#cs:5@game@local');
  });
});
