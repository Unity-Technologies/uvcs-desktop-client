import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@shared/domain/explorer';
import { treeArrowMove } from '../../lib/treeArrowMove';
import type { Column } from '../../ui/table/column';
import { textFilter } from '../../ui/table/columnFilterKinds';
import { rowsShownByColumnFilters } from '../../ui/table/columnFilters';
import { itemTypeName } from './fileColumns';
import { ancestorsOf, buildFileTreeRows, FILE_TREE_FILTER, fileTreeArrowRows, indentOf, sortItems, type FileTreeRow } from './fileTreeRows';

function item(path: string, itemType: TreeItem['itemType'] = 'file'): TreeItem {
  return {
    path,
    name: path.split('/').at(-1)!,
    itemType,
    size: 0,
    date: '',
    isPrivate: false,
    isCheckedOut: false,
    changeset: 1,
    branch: '/main',
    owner: '',
    revisionId: 1,
    parentRevisionId: -1,
    repository: 'game@local',
    itemId: 1,
  };
}

const tree = new Map<string, TreeItem[]>([
  ['', [item('readme.md'), item('src', 'directory'), item('Assets', 'directory')]],
  ['src', [item('src/b.ts'), item('src/a.ts'), item('src/lib', 'directory')]],
]);

describe('buildFileTreeRows', () => {
  it('lists directories first, sorted by name', () => {
    const rows = buildFileTreeRows({ childrenByDirectory: tree, expanded: new Set() });
    expect(rows.map((row) => row.item.path)).toEqual(['Assets', 'src', 'readme.md']);
  });

  it('shows the children of expanded directories and flags unlisted ones as loading', () => {
    const rows = buildFileTreeRows({ childrenByDirectory: tree, expanded: new Set(['src', 'src/lib']) });
    expect(rows.map((row) => [row.item.path, row.depth])).toEqual([
      ['Assets', 0],
      ['src', 0],
      ['src/lib', 1],
      ['src/a.ts', 1],
      ['src/b.ts', 1],
      ['readme.md', 0],
    ]);
    expect(rows.find((row) => row.item.path === 'src/lib')?.isLoading).toBe(true);
  });

  it('puts everything under the workspace root when there is one', () => {
    const root = { item: item('', 'directory'), expanded: true };
    const rows = buildFileTreeRows({ childrenByDirectory: tree, expanded: new Set(['src']), root });
    expect(rows.map((row) => [row.item.path, row.depth])).toEqual([
      ['', 0],
      ['Assets', 1],
      ['src', 1],
      ['src/lib', 2],
      ['src/a.ts', 2],
      ['src/b.ts', 2],
      ['readme.md', 1],
    ]);
  });

  it('shows just the root while it is collapsed, and loading until the root is listed', () => {
    expect(buildFileTreeRows({ childrenByDirectory: tree, expanded: new Set(), root: { item: item('', 'directory'), expanded: false } })).toHaveLength(1);
    const [loading] = buildFileTreeRows({ childrenByDirectory: new Map(), expanded: new Set(), root: { item: item('', 'directory'), expanded: true } });
    expect(loading?.isLoading).toBe(true);
  });
});

describe('big trees', () => {
  it('sorts each listing once, however often the rows are rebuilt', () => {
    const listing = [item('b.ts'), item('a.ts')];
    expect(sortItems(listing)).toBe(sortItems(listing));
    expect(listing.map((entry) => entry.path)).toEqual(['b.ts', 'a.ts']);
  });

  it('lists as the official client does: controlled folders, private folders, controlled files, private files', () => {
    const privately = (entry: TreeItem): TreeItem => ({ ...entry, isPrivate: true });
    const listing = [privately(item('notes.txt')), item('b.ts'), privately(item('build', 'directory')), item('Assets', 'directory'), item('lib', 'xlink'), item('a.ts')];
    expect(sortItems(listing).map((entry) => entry.name)).toEqual(['Assets', 'lib', 'build', 'a.ts', 'b.ts', 'notes.txt']);
  });
});

describe('path helpers', () => {
  it('returns ancestors outermost first', () => {
    expect(ancestorsOf('a/b/c.ts')).toEqual(['a', 'a/b']);
    expect(ancestorsOf('c.ts')).toEqual([]);
  });
});

describe('indentOf', () => {
  it('indents the first levels in full and deeper ones by less, so deep names keep room', () => {
    expect(indentOf(0)).toBe(0);
    expect(indentOf(8)).toBe(128);
    expect(indentOf(9)).toBe(132);
    expect(indentOf(20)).toBe(176);
  });
});

describe('fileTreeArrowRows', () => {
  const rows = buildFileTreeRows({ childrenByDirectory: tree, expanded: new Set(['src']) });
  const arrowRows = fileTreeArrowRows(rows);
  const at = (path: string) => rows.findIndex((row) => row.item.path === path);

  it('opens a closed folder, then steps into it', () => {
    expect(treeArrowMove(arrowRows, at('Assets'), 'ArrowRight')).toEqual({ kind: 'toggle' });
    expect(treeArrowMove(arrowRows, at('src'), 'ArrowRight')).toEqual({ kind: 'moveBy', step: 1 });
    expect(treeArrowMove(arrowRows, at('src/a.ts'), 'ArrowRight')).toBeNull();
  });

  it('closes an open folder, and goes from a child up to its folder', () => {
    expect(treeArrowMove(arrowRows, at('src'), 'ArrowLeft')).toEqual({ kind: 'toggle' });
    expect(treeArrowMove(arrowRows, at('src/b.ts'), 'ArrowLeft')).toEqual({ kind: 'moveBy', step: at('src') - at('src/b.ts') });
    expect(treeArrowMove(arrowRows, at('readme.md'), 'ArrowLeft')).toBeNull();
  });
});

describe('FILE_TREE_FILTER', () => {
  const listed = new Map<string, TreeItem[]>([
    ['', [item('readme.md'), item('src', 'directory'), item('Assets', 'directory')]],
    ['src', [item('src/a.ts'), item('src/b.ts'), item('src/notes.md'), item('src/lib', 'directory')]],
    ['src/lib', [item('src/lib/c.ts')]],
  ]);
  const TYPE: Column<FileTreeRow> = { id: 'type', header: 'Type', render: () => null, filter: textFilter((row) => itemTypeName(row.item)) };
  const shown = (type: string, expanded = ['src', 'src/lib']): FileTreeRow[] => [
    ...rowsShownByColumnFilters(buildFileTreeRows({ childrenByDirectory: listed, expanded: new Set(expanded) }), [TYPE], { type: [type] }, NOW, FILE_TREE_FILTER),
  ];
  const NOW = new Date(2026, 10, 30, 12);
  const paths = (rows: readonly FileTreeRow[]): string[] => rows.map((row) => row.item.path);

  it('keeps the folders leading to a match and those not opened, and drops opened ones holding none', () => {
    expect(paths(shown('MD file'))).toEqual(['Assets', 'src', 'src/notes.md', 'readme.md']);
  });

  it('keeps an open folder still being listed', () => {
    const loading = buildFileTreeRows({ childrenByDirectory: listed, expanded: new Set(['Assets']) });
    expect(paths(rowsShownByColumnFilters(loading, [TYPE], { type: ['MD file'] }, NOW, FILE_TREE_FILTER))).toEqual(['Assets', 'src', 'readme.md']);
  });

  it('moves ← and → through the rows shown: up to the parent, never into a hidden child', () => {
    const rows = shown('MD file');
    const at = (path: string) => rows.findIndex((row) => row.item.path === path);
    expect(treeArrowMove(fileTreeArrowRows(rows), at('src/notes.md'), 'ArrowLeft')).toEqual({ kind: 'moveBy', step: at('src') - at('src/notes.md') });
    expect(treeArrowMove(fileTreeArrowRows(rows), at('src'), 'ArrowRight')).toEqual({ kind: 'moveBy', step: 1 });

    const folders = shown('Folder');
    expect(paths(folders)).toEqual(['Assets', 'src', 'src/lib']);
    expect(treeArrowMove(fileTreeArrowRows(folders), folders.length - 1, 'ArrowRight')).toBeNull();
  });
});
