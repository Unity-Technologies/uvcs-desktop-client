import { describe, expect, it } from 'vitest';
import { WORD_MATCHES_SHOWN } from '@shared/domain/explorer';
import type { DownloadTree } from './downloadSelection';
import { toggled } from './downloadSelection';
import { initialPicks, withFoundToggled } from './downloadPicks';
import { foldersChoicesNeed } from './downloadSearch';
import { CAPPED_NOTE, foundTreeBodyOf, foundTreeOf, foundTreeViewFor } from './foundTree';

const file = (path: string) => ({ path, isDirectory: false });
const folder = (path: string) => ({ path, isDirectory: true });

/** A new workspace's tree: nothing loaded, only the root read (Art, Code and network at the top). */
const tree: DownloadTree = {
  items: new Map([
    [
      '',
      [
        { path: 'Art', isDirectory: true, iconType: 'directory' },
        { path: 'Code', isDirectory: true, iconType: 'directory' },
        { path: 'network', isDirectory: true, iconType: 'directory' },
      ],
    ],
  ]),
  loadedIn: new Map([['', []]]),
};

const found = [file('network/UNIX tools.pdf'), file('Art/Archive/unix.png'), folder('Code/Unix'), file('network/books/unix.epub')];
const none = new Map<string, boolean>();

function shape(rows: ReturnType<typeof foundTreeOf>['rows']) {
  return rows.map((row) => `${'  '.repeat(row.level)}${row.name}${row.expandable ? (row.expanded ? ' v' : ' >') : ''}`);
}

describe('foundTreeOf', () => {
  it('shows what was found and the folders above it, open, folders first, by name, from the paths alone', () => {
    expect(shape(foundTreeOf({ current: true, query: 'unix', found, tree, choices: none, failures: new Map(), collapsed: new Set() }).rows)).toEqual([
      'Art v',
      '  Archive v',
      '    unix.png',
      'Code v',
      '  Unix',
      'network v',
      '  books v',
      '    unix.epub',
      '  UNIX tools.pdf',
    ]);
  });

  it('shows only what was found and the folders above it, never their other items', () => {
    const books: DownloadTree = { items: new Map([['', [{ path: 'algorithms', isDirectory: true, iconType: 'directory' }, { path: 'cloud', isDirectory: true, iconType: 'directory' }]]]), loadedIn: new Map([['', []]]) };
    const rows = foundTreeOf({ current: true, query: 'nutsh', found: [file('algorithms/Algorithms in a Nutshell.pdf')], tree: books, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.map((row) => row.path)).toEqual(['algorithms', 'algorithms/Algorithms in a Nutshell.pdf']);
  });

  it('shows a found xlink as an item downloaded whole, never a folder to open', () => {
    const rows = foundTreeOf({ current: true, query: 'engine', found: [{ path: 'Packages/Engine', isDirectory: true, xlink: true }], tree, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.map((row) => [row.path, row.isDirectory, row.iconType, row.expandable])).toEqual([
      ['Packages', true, 'directory', true],
      ['Packages/Engine', false, 'xlink', false],
    ]);
  });

  it('keeps an xlink that stands for what the search found inside it, though its own name holds no word', () => {
    const rows = foundTreeOf({ current: true, query: 'shader', found: [{ path: 'Packages/Engine', isDirectory: true, xlink: true }], tree, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.map((row) => row.path)).toEqual(['Packages', 'Packages/Engine']);
  });

  it('drops such an xlink while the results answer an older query: it may stand for nothing the words typed now find', () => {
    const rows = foundTreeOf({ current: false, query: 'shader z', found: [{ path: 'Packages/Engine', isDirectory: true, xlink: true }], tree, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows).toEqual([]);
  });

  it('shows a folder found with what was found inside it below it, open', () => {
    const rows = foundTreeOf({ current: true, query: 'unix', found: [folder('Code/Unix'), file('Code/Unix/unix.c')], tree, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(shape(rows)).toEqual(['Code v', '  Unix v', '    unix.c']);
  });

  it('hides what is below a folder the user closed', () => {
    expect(shape(foundTreeOf({ current: true, query: 'unix', found, tree, choices: none, failures: new Map(), collapsed: new Set(['network']) }).rows)).toEqual([
      'Art v',
      '  Archive v',
      '    unix.png',
      'Code v',
      '  Unix',
      'network >',
    ]);
  });

  it('ticks a found item as the whole tree does: a folder ticked means all it holds', () => {
    const choices = toggled('network', tree, none);
    const rows = foundTreeOf({ current: true, query: 'unix', found, tree, choices, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.filter((row) => row.check === true).map((row) => row.path)).toEqual(['network', 'network/books', 'network/books/unix.epub', 'network/UNIX tools.pdf']);
  });

  it('tags only the row a whole download starts at, not what it holds', () => {
    const choices = toggled('network', tree, none);
    const rows = foundTreeOf({ current: true, query: 'unix', found, tree, choices, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.filter((row) => row.marker).map((row) => [row.path, row.marker])).toEqual([['network', 'Download']]);
  });

  it('shows a folder not read yet as mixed when something below it is ticked', () => {
    const choices = new Map([['network/books/unix.epub', true]]);
    const rows = foundTreeOf({ current: true, query: 'unix', found, tree, choices, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.find((row) => row.path === 'network')?.check).toBe('mixed');
    expect(rows.find((row) => row.path === 'network/books')?.check).toBe('mixed');
    expect(rows.find((row) => row.path === 'Art')?.check).toBe(false);
  });

  it('shows a loaded folder not read yet as mixed when an item found in it is not loaded, as the workspace holds only part of it', () => {
    const partlyLoaded: DownloadTree = {
      items: new Map([['', [{ path: 'Art', isDirectory: true, iconType: 'directory' }]]]),
      loadedIn: new Map([
        ['', ['Art']],
        ['Art', ['Art/Roadmap.md']],
      ]),
    };
    const rows = foundTreeOf({ current: true, query: 'md', found: [file('Art/README.md'), file('Art/Roadmap.md')], tree: partlyLoaded, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.map((row) => [row.path, row.check, row.marker])).toEqual([
      ['Art', 'mixed', undefined],
      ['Art/README.md', false, undefined],
      ['Art/Roadmap.md', true, undefined],
    ]);
  });

  it('says a folder above that could not be read on its items', () => {
    const rows = foundTreeOf({ current: true, query: 'unix', found, tree, choices: none, failures: new Map([['Art', 'Couldn’t read this folder']]), collapsed: new Set() }).rows;
    expect(rows.find((row) => row.path === 'Art/Archive/unix.png')).toMatchObject({ note: 'failed', failure: 'Couldn’t read this folder' });
  });

  it('shows one match deep in one folder with only the folders above it: no other item, no folder without a match', () => {
    const books: DownloadTree = {
      items: new Map([
        ['', [{ path: 'algorithms', isDirectory: true, iconType: 'directory' }, { path: 'cloud', isDirectory: true, iconType: 'directory' }, { path: 'code', isDirectory: true, iconType: 'directory' }]],
        ['algorithms', [{ path: 'algorithms/classics', isDirectory: true, iconType: 'directory' }, { path: 'algorithms/Introduction_to_algorithms.pdf', isDirectory: false, iconType: 'file' }]],
      ]),
      loadedIn: new Map([['', []]]),
    };
    const rows = foundTreeOf({ current: true, query: 'NutS', found: [file('algorithms/classics/Algorithms in a Nutshell.pdf')], tree: books, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.map((row) => row.path)).toEqual(['algorithms', 'algorithms/classics', 'algorithms/classics/Algorithms in a Nutshell.pdf']);
  });

  it('shows only what holds every word typed now, never what an earlier query found or letters scattered', () => {
    const stale = [file('algorithms/Algorithms in a Nutshell.pdf'), file('algorithms/Introduction_to_algorithms.pdf'), file('cloud/DevelopingCloudApplications.pdf')];
    const rows = foundTreeOf({ current: true, query: 'NutS', found: stale, tree, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(rows.map((row) => row.path)).toEqual(['algorithms', 'algorithms/Algorithms in a Nutshell.pdf']);
  });

  it('shows at most the matches it can draw quickly, and says there are more', () => {
    const many = Array.from({ length: WORD_MATCHES_SHOWN + 1 }, (_, index) => file(`Docs/note${index}.md`));
    const shown = foundTreeOf({ current: true, query: 'note', found: many, tree, choices: none, failures: new Map(), collapsed: new Set() });
    expect(shown.capped).toBe(true);
    expect(shown.rows.filter((row) => row.path.startsWith('Docs/'))).toHaveLength(WORD_MATCHES_SHOWN);
    expect(foundTreeOf({ current: true, query: 'note', found: many.slice(0, WORD_MATCHES_SHOWN), tree, choices: none, failures: new Map(), collapsed: new Set() }).capped).toBe(false);
  });

  it('shows nothing when nothing was found', () => {
    expect(foundTreeOf({ current: true, query: 'unix', found: [], tree, choices: none, failures: new Map(), collapsed: new Set() })).toEqual({ rows: [], capped: false });
  });
});

describe('foundTreeViewFor', () => {
  it('keeps the selection and closed folders while the query is the same, and starts afresh for another', () => {
    const kept = { query: 'unix', selected: 'network', collapsed: new Set(['Art']) };
    expect(foundTreeViewFor(kept, 'unix')).toBe(kept);
    expect(foundTreeViewFor(kept, 'unix tools')).toEqual({ query: 'unix tools', selected: '', collapsed: new Set() });
    expect(foundTreeViewFor(undefined, 'unix')).toEqual({ query: 'unix', selected: '', collapsed: new Set() });
  });
});

describe('ticking a row of the tree a search shows', () => {
  const shownCheck = (rows: ReturnType<typeof foundTreeOf>['rows'], path: string) => rows.find((row) => row.path === path)!.check;

  it('ticks whole a partly loaded folder it shows mixed, never removing it', () => {
    const partlyLoaded: DownloadTree = {
      items: new Map([['', [{ path: 'Art', isDirectory: true, iconType: 'directory' }]]]),
      loadedIn: new Map([
        ['', ['Art']],
        ['Art', ['Art/Roadmap.md']],
      ]),
    };
    const found = [file('Art/README.md'), file('Art/Roadmap.md')];
    const rows = foundTreeOf({ current: true, query: 'md', found, tree: partlyLoaded, choices: none, failures: new Map(), collapsed: new Set() }).rows;
    expect(shownCheck(rows, 'Art')).toBe('mixed');

    const picks = withFoundToggled(initialPicks(), 'Art', shownCheck(rows, 'Art'));
    expect(picks.choices).toEqual(new Map([['Art', true]]));
    // What it holds is read, so Apply can complete it item by item: `cm` won't download a folder it holds part of.
    expect(foldersChoicesNeed(partlyLoaded, picks.choices)).toEqual(['Art']);
  });

  it('ticks whole a folder ticked with one found item unticked below it, as the whole tree does', () => {
    let picks = withFoundToggled(initialPicks(), 'network', false);
    const rowsOf = () => foundTreeOf({ current: true, query: 'unix', found, tree, choices: picks.choices, failures: new Map(), collapsed: new Set() }).rows;
    picks = withFoundToggled(picks, 'network/UNIX tools.pdf', shownCheck(rowsOf(), 'network/UNIX tools.pdf'));
    expect(shownCheck(rowsOf(), 'network')).toBe('mixed');

    picks = withFoundToggled(picks, 'network', shownCheck(rowsOf(), 'network'));
    expect(picks.choices).toEqual(new Map([['network', true]]));
    expect(shownCheck(rowsOf(), 'network')).toBe(true);
    // Nothing of it is loaded: one rule downloads it whole, with nothing to read first.
    expect(foldersChoicesNeed(tree, picks.choices)).toEqual([]);
  });
});

describe('foundTreeBodyOf', () => {
  const answered = { loading: false, note: null, current: true };
  const unix = foundTreeOf({ current: true, query: 'unix', found, tree, choices: none, failures: new Map(), collapsed: new Set() });

  it('shows the tree of what was found, the cap said only when the results answer what is typed', () => {
    const many = Array.from({ length: WORD_MATCHES_SHOWN + 1 }, (_, index) => file(`Docs/note${index}.md`));
    const capped = foundTreeOf({ current: true, query: 'note', found: many, tree, choices: none, failures: new Map(), collapsed: new Set() });
    expect(foundTreeBodyOf(answered, capped)).toMatchObject({ kind: 'rows', capped: true });
    expect(foundTreeBodyOf({ ...answered, current: false }, capped)).toMatchObject({ kind: 'rows', capped: false });
    expect(foundTreeBodyOf(answered, unix)).toEqual({ kind: 'rows', rows: unix.rows, capped: false });
  });

  it('waits, never blank, while a newer search runs and the older results hold none of the words typed now', () => {
    const olderFiltered = foundTreeOf({ current: true, query: 'unix z', found, tree, choices: none, failures: new Map(), collapsed: new Set() });
    expect(olderFiltered.rows).toEqual([]);
    expect(foundTreeBodyOf({ loading: false, note: null, current: false }, olderFiltered)).toEqual({ kind: 'loading' });
  });

  it('waits for the first results', () => {
    expect(foundTreeBodyOf({ loading: true, note: null, current: false }, { rows: [], capped: false })).toEqual({ kind: 'loading' });
  });

  it('says what the search says when it found nothing', () => {
    expect(foundTreeBodyOf({ loading: false, note: 'No files match “zzz”.', current: true }, { rows: [], capped: false })).toEqual({ kind: 'note', text: 'No files match “zzz”.' });
  });

  it('has the cap say there are more, and how to narrow them', () => {
    expect(CAPPED_NOTE).toBe(`Showing the first ${WORD_MATCHES_SHOWN} matches. Type more to narrow them.`);
  });
});
