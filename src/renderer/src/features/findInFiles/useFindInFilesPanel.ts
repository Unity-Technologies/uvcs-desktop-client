import { useEffect, useMemo, useRef, useState } from 'react';
import type { FileMatches, FindInFilesRequest, LineMatch } from '@shared/domain/findInFiles';
import type { Place } from '@shared/domain/place';
import type { FindOptions } from '@shared/textSearch';
import { EMPTY_SELECTION, singleSelection, type SelectionState } from '../../lib/selection';
import type { FindText } from '../diff/viewer/codeFind';
import { asYouTypeStep, pauseRepeats, resultsOnScreen, SEARCH_PAUSE_MS, typedQuery, type FindInFilesSearch, type TypedQuery } from './findInFilesSearch';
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
  /** Searches what the fields say, at once: Enter. */
  find: () => void;
  /** The text as a search takes it: what the status line says of a regular expression typed halfway. */
  typed: TypedQuery;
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

/**
 * Find in files over a diff's files or the pending changes (docs/features/find-in-files.md): its fields, its search and
 * its results. Typing searches once it pauses (`asYouTypeStep`), Enter and an option at once; the results on screen
 * stay until the next search finds its first line (`resultsOnScreen`). Which versions' lines show filters what it found.
 * Closing it stops the search and keeps the rest, so opening it again shows them as they were.
 */
export function useFindInFilesPanel<T>({ place, files: searched, open, setOpen, show }: FindInFilesPanelOptions<T>): FindInFilesPanel {
  const [query, setQueryState] = useState('');
  const [options, setOptionsState] = useState<FindOptions>(NO_OPTIONS);
  const [shown, setShown] = useState<ShownVersions>('both');
  const [fileTypes, setFileTypesState] = useState('');
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [selection, setSelection] = useState<SelectionState>(EMPTY_SELECTION);
  // What it downloads is kept for the page, or the place's views (this visit) (`DownloadsScopeContext`).
  const finder = useFindInFiles(place, useDownloadsScope());

  // The search typing asks once it pauses (`SEARCH_PAUSE_MS`); Enter, an option or the next key cancels it.
  const pause = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPause = (): void => {
    if (pause.current !== null) clearTimeout(pause.current);
    pause.current = null;
  };
  useEffect(() => cancelPause, []);

  const onScreen = resultsOnScreen(finder.search);
  const found = onScreen.files;
  const files = useMemo(() => filesShown(found, shown), [found, shown]);
  const rows = useMemo(
    () =>
      findResultRows(files, folded, (path) => {
        const item = searched.byPath.get(path);
        return item === undefined ? undefined : searched.headerOf(item);
      }),
    [files, folded, searched],
  );

  // The last search asked: a pause asking it again while it runs or after it ran asks nothing (`pauseRepeats`).
  const lastAsked = useRef<FindInFilesRequest | null>(null);
  const run = (changed: { query?: string; options?: FindOptions } = {}, onPause = false): void => {
    cancelPause();
    const text = { query: changed.query ?? query, options: changed.options ?? options };
    if (typedQuery(text.query, text.options) !== 'valid') return;
    const request: FindInFilesRequest = { ...text, fileTypes, files: searched.scope, ...(onPause && { onPause }) };
    if (onPause && pauseRepeats(finder.search, lastAsked.current, request)) return;
    lastAsked.current = request;
    setFolded(new Set());
    setSelection(EMPTY_SELECTION);
    finder.find(request);
  };
  // What a pause searches is read as it fires, from the latest render: the text, the files, the page's scope.
  const runOnPause = useRef(run);
  runOnPause.current = run;

  // Typing searches once it pauses (`asYouTypeStep`): an emptied field clears, a pattern typed halfway waits.
  const typedIn = (typedText: string): void => {
    cancelPause();
    const step = asYouTypeStep(typedQuery(typedText, options), finder.search);
    if (step === 'clear') {
      lastAsked.current = null;
      return finder.clear();
    }
    if (step === 'hold') return;
    pause.current = setTimeout(() => runOnPause.current({}, true), SEARCH_PAUSE_MS);
  };

  const select = (next: SelectionState): void => {
    setSelection(next);
    const row = rows.find((one) => one.key === next.anchor);
    const item = row && searched.byPath.get(row.path);
    if (!row || item === undefined) return;
    show(item, row.kind === 'line' && onScreen.text ? { match: row.match, text: onScreen.text } : null);
  };

  const setFoldedOf = (path: string, isFolded: boolean): void =>
    setFolded((current) => {
      const next = new Set(current);
      if (isFolded) next.add(path);
      else next.delete(path);
      return next;
    });

  const typed = typedQuery(query, options);

  return {
    open,
    // Closing it stops the search, and with it any download it was about to ask: what it found stays.
    setOpen: (opened) => {
      if (!opened) {
        cancelPause();
        finder.stop();
      }
      setOpen(opened);
    },
    query,
    setQuery: (typedText) => {
      setQueryState(typedText);
      typedIn(typedText);
    },
    options,
    // A click on an option is deliberate: it searches at once, typing or not.
    setOptions: (picked) => {
      setOptionsState(picked);
      cancelPause();
      if (typedQuery(query, picked) === 'valid') run({ options: picked });
    },
    shown,
    setShown,
    files,
    fileTypes,
    setFileTypes: (types) => {
      setFileTypesState(types);
      typedIn(query);
    },
    find: () => run(),
    typed,
    openOn: (selected) => {
      setOpen(true);
      const text = searchTextOfSelection(selected);
      if (text === null) return;
      setQueryState(text);
      run({ query: text });
    },
    stop: () => {
      cancelPause();
      finder.stop();
    },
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
