import { WORD_MATCHES_SHOWN, type FoundPath } from '@shared/domain/explorer';
import { pathMatchesWords, pathQueryWords } from '@shared/pathWords';
import { parentOf } from '../../lib/paths';
import { ancestorsOf } from '../files/fileTreeRows';
import type { CheckState } from '../../ui/Checkbox';
import { downloadSearchRow, type DownloadSearchRow } from './downloadSearch';
import { isFolderRead, type DownloadTree, type DownloadedChoices } from './downloadSelection';
import { rowMarker, type DownloadChange, type DownloadRow } from './downloadTree';

const ROOT = '';

/** A row's checkbox and what Apply does to it, worked out once per path. */
interface FoundState {
  row: DownloadSearchRow;
  check: CheckState;
  change: DownloadChange;
}

/** The tree a search shows: its rows, and whether it found more than it shows (`WORD_MATCHES_SHOWN`). */
export interface FoundTree {
  rows: DownloadRow[];
  capped: boolean;
}

/** What the user did in the tree a search shows: its row selected and the folders closed. A new query starts afresh. */
export interface FoundTreeView {
  query: string;
  selected: string;
  collapsed: ReadonlySet<string>;
}

/** The view of the tree `query` shows: the one kept while the query is the same, else nothing selected or closed. */
export function foundTreeViewFor(kept: FoundTreeView | undefined, query: string): FoundTreeView {
  return kept?.query === query ? kept : { query, selected: ROOT, collapsed: new Set() };
}

/** What the tree a search shows says under it when the search found more than it shows. */
export const CAPPED_NOTE = `Showing the first ${WORD_MATCHES_SHOWN} matches. Type more to narrow them.`;

const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }).compare;

interface FoundTreeInput {
  /** The query typed now: what the search found is held to it (`pathMatchesWords`). */
  query: string;
  /** Whether what was found answers `query`, not one typed before it (`RepositoryFileSearchView.current`). */
  current: boolean;
  /** What the search found, in the order the tree lists them; one more than it shows when there are more. */
  found: readonly FoundPath[];
  tree: DownloadTree;
  choices: DownloadedChoices;
  failures: ReadonlyMap<string, string>;
  collapsed: ReadonlySet<string>;
}

/**
 * The tree a search shows, in place of the whole one: the items it found that hold the words typed now, and the
 * folders above them, nothing else, open unless the user closed one, built from the paths alone (each path names its
 * folders), so it reads nothing more. Each folder lists folders first, then files, by name, as the tree does.
 * Checkboxes and Download or Remove pills are the whole tree's (`downloadSearchRow`): a folder ticked means all of it,
 * and a folder not read yet shows mixed when what's ticked below it, or an item found below it, differs from it
 * (`checkWithChoicesBelow`, `stateOf`).
 */
export function foundTreeOf({ query, current, found, tree, choices, failures, collapsed }: FoundTreeInput): FoundTree {
  // A search keeps showing what the query before it found until its own results come: held to the words typed now, an
  // item that no longer matches never shows.
  const words = pathQueryWords(query);
  // An xlink stands for what matched inside it (`WordMatchedPaths`), so its own name may hold no word: kept only while
  // the results answer the query typed now, as an older query's may stand for nothing the words typed now find.
  const shown = found.slice(0, WORD_MATCHES_SHOWN).filter((item) => (item.xlink && current) || pathMatchesWords(item.path, words));
  // An xlink is downloaded whole, like a file: its own repository's folders aren't chosen here.
  const xlinks = new Set(shown.filter((item) => item.xlink).map((item) => item.path));
  const folders = new Set(shown.filter((item) => item.isDirectory && !item.xlink).map((item) => item.path));
  const children = new Map<string, Set<string>>();
  for (const { path } of shown) {
    for (const at of [...ancestorsOf(path), path]) {
      if (at !== path) folders.add(at);
      const parent = parentOf(at);
      const siblings = children.get(parent) ?? new Set();
      siblings.add(at);
      children.set(parent, siblings);
    }
  }
  const ordered = (parent: string): string[] =>
    [...(children.get(parent) ?? [])].sort((a, b) => Number(folders.has(b)) - Number(folders.has(a)) || byName(nameOf(a), nameOf(b)));

  // Each row's checkbox and change, from the bottom up: a folder the tree hasn't read shows mixed when an item below it
  // shows otherwise (`stateOf`).
  const states = new Map<string, FoundState>();
  const stateOf = (path: string): FoundState => {
    const known = states.get(path);
    if (known) return known;
    const row = downloadSearchRow(path, tree, choices, failures);
    let state: FoundState;
    if (row.kind !== 'check') state = { row, check: false, change: 'none' };
    else {
      const below = ordered(path).map(stateOf);
      const own = checkWithChoicesBelow(path, folders.has(path), row.check, tree, choices);
      const unread = folders.has(path) && !isFolderRead(path, tree);
      const differs = unread && own !== 'mixed' && below.some((child) => child.row.kind === 'check' && child.check !== own);
      state = differs ? { row, check: 'mixed', change: 'mixed' } : { row, check: own, change: own === 'mixed' ? 'mixed' : row.change };
    }
    states.set(path, state);
    return state;
  };

  const rows: DownloadRow[] = [];
  const visit = (path: string, level: number, parentChange: DownloadChange | undefined): void => {
    const isDirectory = folders.has(path);
    const below = ordered(path);
    const expandable = below.length > 0;
    const expanded = expandable && !collapsed.has(path);
    const { row, check, change } = stateOf(path);
    rows.push({
      path,
      name: nameOf(path),
      level,
      isDirectory,
      iconType: xlinks.has(path) ? 'xlink' : isDirectory ? 'directory' : 'file',
      expanded,
      expandable,
      check,
      change,
      marker: rowMarker(change, parentChange),
      note: row.kind === 'loading' ? 'loading' : row.kind === 'failed' ? 'failed' : undefined,
      failure: row.kind === 'failed' ? row.failure : undefined,
    });
    if (expanded) for (const child of below) visit(child, level + 1, change);
  };
  for (const path of ordered(ROOT)) visit(path, 0, undefined);
  return { rows, capped: found.length > WORD_MATCHES_SHOWN };
}

/**
 * A folder the tree hasn't read shows its own choice (`checkStateOf`), which knows nothing of what's ticked below it:
 * when anything below was ticked the other way, it is mixed.
 */
function checkWithChoicesBelow(path: string, isDirectory: boolean, check: CheckState, tree: DownloadTree, choices: DownloadedChoices): CheckState {
  if (check === 'mixed' || !isDirectory || isFolderRead(path, tree)) return check;
  const below = [...choices].some(([at, ticked]) => at.startsWith(`${path}/`) && ticked !== check);
  return below ? 'mixed' : check;
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** What the frame of a search shows: a spinner while it reads, what it says when it found nothing, or its tree. */
export type FoundTreeBody = { kind: 'loading' } | { kind: 'note'; text: string } | { kind: 'rows'; rows: DownloadRow[]; capped: boolean };

/**
 * The frame of a search, from what it read (`repositoryFileSearchView`) and its tree (`foundTreeOf`): the tree when it
 * has rows, the cap said only when the results answer the query typed now (`current`); a spinner while the first
 * results come, or while a newer search runs and the older results hold none of the words typed now, so the frame is
 * never blank; else what the search says (no match, a failure).
 */
export function foundTreeBodyOf(view: { loading: boolean; note: string | null; current: boolean }, found: FoundTree): FoundTreeBody {
  if (found.rows.length > 0) return { kind: 'rows', rows: found.rows, capped: found.capped && view.current };
  if (view.loading || !view.current || view.note === null) return { kind: 'loading' };
  return { kind: 'note', text: view.note };
}
