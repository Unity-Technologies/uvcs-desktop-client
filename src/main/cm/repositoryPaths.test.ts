import { describe, expect, it } from 'vitest';
import { RecordReader } from './formatRecords';
import { formatOutput } from './testing/cmOutput';
import { listedPathLine, readListedPath, readListedPathLine, repositoryPathsArgs, type ListedPath } from './repositoryPaths';

describe('repositoryPathsArgs', () => {
  it("lists the whole tree at a changeset, its items' type, path, name, which tells an xlink, and size", () => {
    expect(repositoryPathsArgs('cs:12@game@local')).toEqual(['ls', '/', '-R', '--tree=cs:12@game@local', '--format={type}\u001f{path}\u001f{name}\u001f{size}\u001e']);
  });
});

describe('readListedPath', () => {
  it('reads each item as cm prints it, without the leading slash, and leaves out the root', () => {
    const output = formatOutput(
      ['dir', '/', '.', '0'],
      ['dir', '/Assets', 'Assets', '0'],
      ['txt', '/Assets/Player.cs', 'Player.cs', '1204'],
      ['bin', '/Assets/Ñandú café.png', 'Ñandú café.png', '7340032'],
      ['dir', '/lib/theme', 'theme', '0'],
    );
    const reader = new RecordReader(readListedPath);
    reader.read(Buffer.from(output, 'utf8'));

    expect(reader.finish()).toEqual([
      { item: { path: 'Assets', isDirectory: true }, size: 0 },
      { item: { path: 'Assets/Player.cs', isDirectory: false }, size: 1204 },
      { item: { path: 'Assets/Ñandú café.png', isDirectory: false }, size: 7340032 },
      { item: { path: 'lib/theme', isDirectory: true }, size: 0 },
    ]);
  });

  it('reads the paths Windows prints, its separators made forward slashes as the tree names them', () => {
    const reader = new RecordReader(readListedPath);
    reader.read(Buffer.from(formatOutput(['dir', '/'], ['dir', '/Assets'], ['txt', '/Assets\\Scripts\\Player.cs', 'Player.cs', '12']), 'utf8'));

    expect(reader.finish()).toEqual([
      { item: { path: 'Assets', isDirectory: true }, size: 0 },
      { item: { path: 'Assets/Scripts/Player.cs', isDirectory: false }, size: 12 },
    ]);
  });

  it('tells an xlink by the name cm gives it, a folder the listing walks into', () => {
    const reader = new RecordReader(readListedPath);
    reader.read(
      Buffer.from(
        formatOutput(
          ['dir', '/', '.', '0'],
          ['dir', '/Packages/Engine', 'Engine -> wxlink -> / 1@xlinks-demo-lib@local', '0'],
          ['txt', '/Packages/Engine/Runtime/Physics.cs', 'Physics.cs', '300'],
          ['dir', '/Packages/Shaders', 'Shaders -> xlink -> /Shaders 1@xlinks-demo-lib@local', '0'],
        ),
        'utf8',
      ),
    );

    expect(reader.finish()).toEqual([
      { item: { path: 'Packages/Engine', isDirectory: true, xlink: true }, size: 0 },
      { item: { path: 'Packages/Engine/Runtime/Physics.cs', isDirectory: false }, size: 300 },
      { item: { path: 'Packages/Shaders', isDirectory: true, xlink: true }, size: 0 },
    ]);
  });

  it('counts a file of no size it can read as empty', () => {
    const reader = new RecordReader(readListedPath);
    reader.read(Buffer.from(formatOutput(['txt', '/a.txt', 'a.txt', ''], ['txt', '/b.txt', 'b.txt', '-1']), 'utf8'));

    expect(reader.finish().map((listed) => listed.size)).toEqual([0, 0]);
  });
});

describe('a tree file line', () => {
  it('reads back as written: folders, xlinks, and files with their sizes', () => {
    const items: ListedPath[] = [
      { item: { path: 'Assets', isDirectory: true }, size: 0 },
      { item: { path: 'Assets/A file with spaces.cs', isDirectory: false }, size: 2048 },
      { item: { path: 'Assets/empty.txt', isDirectory: false }, size: 0 },
      { item: { path: 'Packages/Engine', isDirectory: true, xlink: true }, size: 0 },
    ];
    for (const listed of items) expect(readListedPathLine(listedPathLine(listed).trimEnd())).toEqual(listed);
  });

  it('leaves out an item whose path holds a line break, so every line is one item', () => {
    expect(listedPathLine({ item: { path: 'odd\nname.txt', isDirectory: false }, size: 1 })).toBe('');
  });

  it('reads nothing from an empty or unknown line', () => {
    expect(readListedPathLine('')).toBeUndefined();
    expect(readListedPathLine('d')).toBeUndefined();
    expect(readListedPathLine('f12')).toBeUndefined();
    expect(readListedPathLine('f12 ')).toBeUndefined();
    expect(readListedPathLine('qAssets')).toBeUndefined();
  });
});
