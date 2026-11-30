import { describe, expect, it } from 'vitest';
import { fitsCommandLine } from './commandLineLimit';
import { formatOutput, recordsIn } from './testing/cmOutput';
import { readRemovedItemInfo, removedItemsArgs, removedItemSpec, removedItemSpecs } from './removedItemSpec';

function fileInfo(fields: Record<string, string>): string {
  return `<FileInfo>${Object.entries(fields)
    .map(([name, value]) => `<${name}>${value}</${name}>`)
    .join('')}</FileInfo>`;
}

function fileInfos(parent: Record<string, string>, item: Record<string, string>): string {
  return `<?xml version="1.0" encoding="utf-8"?><FileInfos>${fileInfo(parent)}${fileInfo(item)}</FileInfos>`;
}

const removed = { ServerPath: '/ignored', RevisionChangeset: '7', Status: 'deleted', RepSpec: '' };

describe('removedItemSpec', () => {
  it('points at the loaded changeset of an item at the workspace root', () => {
    const xml = fileInfos({ ServerPath: '/', RepSpec: 'game@local', IsXlink: 'false' }, removed);
    expect(removedItemSpec(xml, 'a.txt')).toBe('serverpath:/a.txt#cs:7@game@local');
  });

  it('keeps the folder path of a nested item', () => {
    const xml = fileInfos({ ServerPath: '/src/core', RepSpec: 'game@local', IsXlink: 'false' }, removed);
    expect(removedItemSpec(xml, 'a.ts')).toBe('serverpath:/src/core/a.ts#cs:7@game@local');
  });

  it('looks for a direct child of an xlink at the root of the xlinked repository', () => {
    const xml = fileInfos({ ServerPath: '/lib', RepSpec: 'lib@local', IsXlink: 'true' }, removed);
    expect(removedItemSpec(xml, 'inner.txt')).toBe('serverpath:/inner.txt#cs:7@lib@local');
  });

  it('uses the path in the xlinked repository for folders under an xlink', () => {
    const xml = fileInfos({ ServerPath: '/sub', RepSpec: 'lib@local', IsXlink: 'false', IsUnderXlink: 'true' }, removed);
    expect(removedItemSpec(xml, 'x.txt')).toBe('serverpath:/sub/x.txt#cs:7@lib@local');
  });

  it('has no spec for an item without a loaded revision, instead of one at changeset -1', () => {
    const xml = fileInfos({ ServerPath: '/src', RepSpec: 'game@local', IsXlink: 'false' }, { ...removed, RevisionChangeset: '-1', Status: 'added' });
    expect(removedItemSpec(xml, 'f5.txt')).toBeNull();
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
