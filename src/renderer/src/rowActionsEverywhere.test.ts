import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filesUnder, isAppSource } from '@shared/testing/filesUnder';

/** A file's source and the sources of the app files it imports by a relative path: a list and its row components. */
function sourceWithItsImports(file: string): string {
  const source = readFileSync(file, 'utf8');
  const imported = [...source.matchAll(/from '(\.{1,2}\/[^']+)'/g)]
    .map(([, specifier]) => resolve(dirname(file), specifier!))
    .flatMap((path) => [`${path}.tsx`, `${path}.ts`].filter((candidate) => existsSync(candidate)));
  return [source, ...imported.map((path) => readFileSync(path, 'utf8'))].join('\n');
}

/** The lists whose highlighted result opens its actions from the keyboard (`isRowMenuKey`), the key's own files aside. */
const rowMenuLists = filesUnder(__dirname, isAppSource)
  .filter((file) => !['rowMenu.ts', 'RowActionsButton.tsx'].includes(basename(file)))
  .filter((file) => /\bisRowMenuKey\(/.test(readFileSync(file, 'utf8')))
  .map((file) => ({ name: basename(file), source: sourceWithItsImports(file) }));

/**
 * Every list driven from its filter offers a result's actions the same three ways: Tab (or the menu key), the "…" on
 * the highlighted row (`RowActionsButton`), and a right click on any row, which open one menu at that button.
 * It reads the list's file and the files it imports for the button and an `onContextMenu`, not which element holds
 * them: a guard against a list forgetting one, not a proof the right click is on its rows.
 */
describe('lists whose results have actions', () => {
  it('include the palette, Go to file and the branch and workspace switchers', () => {
    expect(rowMenuLists.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['CommandPalette.tsx', 'GoToFileDialog.tsx', 'BranchSearchList.tsx', 'WorkspaceSwitcherRows.tsx']),
    );
  });

  it('each show the "…" and open it on a right click', () => {
    const inconsistent = rowMenuLists
      .filter(({ source }) => !/<RowActionsButton\b/.test(source) || !/\bonContextMenu=/.test(source) || /<ActionContextMenu\b/.test(source))
      .map(({ name }) => name);
    expect(inconsistent).toEqual([]);
  });
});

/** The app's sources, each with the app files it imports, read once for the rules below. */
const appSources = filesUnder(__dirname, isAppSource)
  .filter((file) => !file.endsWith('.test.ts'))
  .map((file) => ({ name: basename(file), source: readFileSync(file, 'utf8'), file }));

/**
 * Where a "…" icon may be drawn apart from the two buttons that are the "…": a sidebar item named More, which opens a
 * list of views and is no object's actions; a merge conflict's status while it is read or applied, a status icon.
 */
const ICON_NOT_A_MENU = ['OverflowingNavGroups.tsx', 'ConflictStatusChip.tsx'];

/**
 * One "…" in every list, card and header (docs/architecture/lists.md "Row actions"): a row's is `RowActionsButton`,
 * which takes no room and shows as its row says; a card's or a header's is `MoreActionsButton`, always shown.
 */
describe('the "…" of rows, cards and headers', () => {
  it('is drawn only by RowActionsButton and MoreActionsButton', () => {
    const drawnElsewhere = appSources
      .filter(({ name }) => !['RowActionsButton.tsx', 'MoreActionsButton.tsx', ...ICON_NOT_A_MENU].includes(name))
      .filter(({ source }) => /\b(Lucide)?(MoreHorizontal|MoreVertical|Ellipsis|EllipsisVertical)(Icon)?\b/.test(source.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')))
      .map(({ name }) => name);
    expect(drawnElsewhere).toEqual([]);
  });

  // A guard against a row forgetting its marks, not a proof they're on that row: it reads the file and what it imports.
  it('on a row, comes with the row saying when it shows and what fades under it', () => {
    const unmarked = appSources
      .filter(({ name, source }) => name !== 'RowActionsButton.tsx' && /<RowActionsButton\b/.test(source))
      .filter(({ file }) => {
        const source = sourceWithItsImports(file);
        const overTheRow = [...readFileSync(file, 'utf8').matchAll(/<RowActionsButton\b[\s\S]*?\/>/g)].some(([element]) => !/\bplace=/.test(element) || /\bplace="overContent"/.test(element));
        return !/\.\.\.rowActionsShown\(/.test(source) || (overTheRow && !/(\.\.\.|\? )ROW_CONTENT\b/.test(source));
      })
      .map(({ name }) => name);
    expect(unmarked).toEqual([]);
  });
});
