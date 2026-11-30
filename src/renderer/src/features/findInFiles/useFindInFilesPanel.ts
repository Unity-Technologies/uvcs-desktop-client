import { useMemo, useRef, useState } from 'react';
import type { FileMatches, LineMatch } from '@shared/domain/findInFiles';
import type { Place } from '@shared/domain/place';
import type { FindOptions } from '@shared/textSearch';
import { EMPTY_SELECTION, singleSelection, type SelectionState } from '../../lib/selection';
import type { FindText } from '../diff/viewer/codeFind';
import { searchesAgain, type FindInFilesSearch } from './findInFilesSearch';
import { filesShown, findResultRows, resultKeyAction, searchTextOfSelection, type FindResultRow, type ShownVersions } from './findResultRows';
import type { SearchedFiles } from './searchedFiles';
import { useFindInFiles } from './useFindInFiles';
import { useDownloadsScope } from '../../app/navigation/downloadsScopes';

interface FindInFilesPanelOptions<T> {
  place: Place;
  /** The files it searches: those the list beside the diff shows (a diff's entries, the pending changes). */
  files: SearchedFiles<T>;
  /** Whether it shows, in place of the list: kept by the list's owner, whose filter bar has the button that opens it. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Shows a file's diff: at a line it found, its matches marked with the text searched (`found`), or the file alone. */
  show: (item: T, found: { match: LineMatch; text: FindText } | null) => void;
  /** Who keeps what it downloads (`downloadsScopes`): Changes' own; else the page around. */
  scope?: string;
}

/** What `FindInFilesPane` shows and does. */
export interface FindInFilesPanel {
  open: boolean;
  setOpen: (open: boolean) => void;
  query: string;
  setQuery: (query: string) => void;
  options: FindOptions;
  setOptions: (options: FindOptions) => void;
  /** Which versions' lines show (`filesShown`): a filter of what was found, switched with no search. */
  shown: ShownVersions;
  setShown: (shown: ShownVersions) => void;
  /** The files found, with the lines of the versions shown. */
  files: FileMatches[];
  fileTypes: string;
  setFileTypes: (fileTypes: string) => void;
  /** Searches what the fields say. */
  find: () => void;
  /**
   * Opens it (⇧⌘F, the button): on the text selected in the diff, searched at once, when it's one line
   * (`searchTextOfSelection`); else as it was left.
   */
  openOn: (selected: string | null) => void;
  stop: () => void;
  search: FindInFilesSearch;
  rows: FindResultRow[];
  selection: SelectionState;
  /** Selects a row, showing its file's diff (at its line). */
  select: (selection: SelectionState) => void;
  /** A row's own keys (← →: `resultKeyAction`); true when it took the key. */
  rowKey: (row: FindResultRow, key: string) => boolean;
  toggleFolded: (path: string) => void;
  /** How many files it reads (`SearchedFiles.fileCount`). */
  fileCount: number;
  /** What the files are (`SearchedFiles.whose`). */
  whose: string;
}

const NO_OPTIONS: FindOptions = { matchCase: false, wholeWord: false, regex: false };
const NO_FILES: FileMatches[] = [];

/**
 * Find in files over a diff's files or the pending changes (docs/features/find-in-files.md): its fields, its search and
 * its results. Closing it keeps them all, so opening it again shows them as they were. Once a search ran, changing how
 * it matches runs it again, and which versions' lines show filters what it found; typing never searches (each search
 * may download what wasn't read yet).
 */
export function useFindInFilesPanel<T>({ place, files: searched, open, setOpen, show, scope }: FindInFilesPanelOptions<T>): FindInFilesPanel {
  const [query, setQuery] = useState('');
  const [options, setOptionsState] = useState<FindOptions>(NO_OPTIONS);
  const [shown, setShown] = useState<ShownVersions>('both');
  const [fileTypes, setFileTypes] = useState('');
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [selection, setSelection] = useState<SelectionState>(EMPTY_SELECTION);
  const pageScope = useDownloadsScope();
  const finder = useFindInFiles(place, scope ?? pageScope);
  // The text the results were found with: what the diff marks at a line found, whatever the field says since.
  const searchedText = useRef<FindText | null>(null);

  const found = finder.search.kind === 'idle' ? NO_FILES : finder.search.files;
  const files = useMemo(() => filesShown(found, shown), [found, shown]);
  const rows = useMemo(
    () =>
      findResultRows(files, folded, (path) => {
        const item = searched.byPath.get(path);
        return item === undefined ? undefined : searched.headerOf(item);
      }),
    [files, folded, searched],
  );

  const run = (changed: { query?: string; options?: FindOptions } = {}): void => {
    const text = { query: changed.query ?? query, options: changed.options ?? options };
    if (text.query === '') return;
    searchedText.current = text;
    setFolded(new Set());
    setSelection(EMPTY_SELECTION);
    finder.find({ ...text, fileTypes, files: searched.scope });
  };

  const select = (next: SelectionState): void => {
    setSelection(next);
    const row = rows.find((one) => one.key === next.anchor);
    const item = row && searched.byPath.get(row.path);
    if (!row || item === undefined) return;
    show(item, row.kind === 'line' && searchedText.current ? { match: row.match, text: searchedText.current } : null);
  };

  const setFoldedOf = (path: string, isFolded: boolean): void =>
    setFolded((current) => {
      const next = new Set(current);
      if (isFolded) next.add(path);
      else next.delete(path);
      return next;
    });

  return {
    open,
    setOpen,
    query,
    setQuery,
    options,
    setOptions: (picked) => {
      setOptionsState(picked);
      if (searchesAgain(finder.search, query)) run({ options: picked });
    },
    shown,
    setShown,
    files,
    fileTypes,
    setFileTypes,
    find: () => run(),
    openOn: (selected) => {
      setOpen(true);
      const text = searchTextOfSelection(selected);
      if (text === null) return;
      setQuery(text);
      run({ query: text });
    },
    stop: finder.stop,
    search: finder.search,
    rows,
    selection,
    select,
    rowKey: (row, key) => {
      const action = resultKeyAction(row, key);
      if (!action) return false;
      if (action.kind === 'fold') setFoldedOf(action.path, action.folded);
      else select(singleSelection(action.key));
      return true;
    },
    toggleFolded: (path) => setFoldedOf(path, !folded.has(path)),
    fileCount: searched.fileCount,
    whose: searched.whose,
  };
}
