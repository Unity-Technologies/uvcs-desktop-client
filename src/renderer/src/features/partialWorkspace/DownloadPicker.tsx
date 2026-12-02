import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TAKES_ESCAPE } from '../../lib/modalDialog';
import { classNames } from '../../lib/classNames';
import { Checkbox } from '../../ui/Checkbox';
import { KeyHints } from '../../ui/KeyHints';
import { SearchField } from '../../ui/SearchField';
import { Spinner } from '../../ui/Spinner';
import { searchesFor, type RepositoryFileSearchView } from '../repositoryFiles/repositoryFileSearch';
import { RepositoryFileSearchList } from '../repositoryFiles/RepositoryFileSearchList';
import { fieldKeyAction, keyboardStartsIn, RESULTS_KEY_HINTS, resultsKeyAction, type PickerKey } from './downloadPickerKeys';
import type { DownloadSearchRow } from './downloadSearch';
import type { DownloadRow } from './downloadTree';
import { DownloadTreeView } from './DownloadTreeView';
import styles from './DownloadPicker.module.css';
import treeStyles from './DownloadTreeView.module.css';

interface DownloadPickerProps {
  /** What the tree is for, to screen readers. */
  label: string;
  rows: readonly DownloadRow[];
  selected: string;
  /** Tags the rows Apply downloads or removes: not for a new workspace, where every pick downloads. */
  showsChanges: boolean;
  /** Whether the search field shows: only once there's a tree to search. */
  searchable: boolean;
  /** Opened on an item (Files' menu): the keyboard starts in the tree, on it (`keyboardStartsIn`). */
  opensOnItem?: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  /** What the search found (`repositoryFileSearchView`), and each result's checkbox (`downloadSearchRow`). */
  search: RepositoryFileSearchView;
  foundRows: ReadonlyMap<string, DownloadSearchRow>;
  /** Sizes the tree's frame and the results' alike, so the dialog keeps its size whichever shows. */
  frameClassName: string;
  onSelect: (path: string) => void;
  onToggleExpanded: (path: string) => void;
  onToggleChecked: (path: string) => void;
  /** A result ticked: the folders above it have to be read too. */
  onToggleFound: (path: string) => void;
  /** Shows a result in the tree: the folders above it open, and it selected. */
  onReveal: (path: string) => void;
}

function pickerKey(event: KeyboardEvent): PickerKey {
  return { key: event.key, modified: event.metaKey || event.ctrlKey || event.altKey };
}

/**
 * A repository's tree to tick what a workspace downloads, with a search above it that finds an item anywhere. While
 * searching, what it found stands where the tree was; Esc, the field's ×, or showing a result in the tree goes back to
 * the tree as it was left. The keyboard moves between the field and the list (`downloadPickerKeys`).
 */
export function DownloadPicker(props: DownloadPickerProps) {
  const { label, rows, selected, showsChanges, searchable, opensOnItem = false, query, onQueryChange, search, foundRows, frameClassName } = props;
  const { onSelect, onToggleExpanded, onToggleChecked, onToggleFound, onReveal } = props;
  const [highlighted, setHighlighted] = useState(0);
  const [startsIn] = useState(() => keyboardStartsIn({ searchable, opensOnItem }));
  const [treeFocusAsked, setTreeFocusAsked] = useState(0);
  const fieldRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<{ focus: () => void }>(null);
  const searching = searchable && searchesFor(query);
  const checkable = (path: string) => foundRows.get(path)?.kind === 'check';

  // The tree takes the keyboard once it shows again: it stays mounted while the results show (hidden).
  useEffect(() => {
    if (treeFocusAsked > 0) treeRef.current?.focus();
  }, [treeFocusAsked]);

  const changeQuery = (value: string): void => {
    onQueryChange(value);
    setHighlighted(0);
  };
  const backToTree = (): void => {
    changeQuery('');
    setTreeFocusAsked((asked) => asked + 1);
  };
  const reveal = (path: string): void => {
    onReveal(path);
    backToTree();
  };
  const focusField = (typed?: string): void => {
    if (typed !== undefined) changeQuery(query + typed);
    fieldRef.current?.focus();
  };
  const focusList = (select: string | undefined): void => {
    if (searching) return resultsRef.current?.focus();
    if (select !== undefined) onSelect(select);
    treeRef.current?.focus();
  };

  const onFieldKeyDown = (event: KeyboardEvent): void => {
    const action = fieldKeyAction(pickerKey(event), { searching, view: search, highlighted, treeRows: rows, selected });
    if (!action) return;
    event.preventDefault();
    if (action.kind === 'focusList') focusList(action.select);
    else reveal(action.path);
  };

  const onResultsKeyDown = (event: KeyboardEvent): void => {
    const action = resultsKeyAction(pickerKey(event), { highlighted, view: search, checkable });
    if (!action) return;
    event.preventDefault();
    if (action.kind === 'highlight') setHighlighted(action.index);
    else if (action.kind === 'toggle') onToggleFound(action.path);
    else if (action.kind === 'reveal') reveal(action.path);
    else if (action.kind === 'focusField') focusField(action.typed);
    else if (action.kind === 'clearSearch') backToTree();
  };

  return (
    <>
      {searchable && (
        <div className={styles.search} {...(searching ? TAKES_ESCAPE : {})}>
          <SearchField
            ref={fieldRef}
            value={query}
            onChange={changeQuery}
            onKeyDown={onFieldKeyDown}
            placeholder="Find files and folders by name"
            width="100%"
            clearable
            autoFocus={startsIn === 'field'}
          />
        </div>
      )}
      {searching && (
        <div ref={resultsRef} className={classNames(styles.found, frameClassName)} tabIndex={0} onKeyDown={onResultsKeyDown} aria-label="Files and folders found" {...TAKES_ESCAPE}>
          <div className={styles.foundList}>
            <RepositoryFileSearchList
              view={search}
              highlighted={highlighted}
              onHighlight={setHighlighted}
              onPick={reveal}
              lead={(path) => {
                const found = foundRows.get(path);
                if (found?.kind === 'loading') return <Spinner size={12} />;
                if (found?.kind !== 'check') return null;
                return <Checkbox checked={found.check} focusable={false} ariaLabel={found.label} onChange={() => onToggleFound(path)} />;
              }}
              end={(path) => {
                const found = foundRows.get(path);
                if (found?.kind === 'failed') return <span className={treeStyles.failed}>{found.failure}</span>;
                if (!showsChanges || found?.kind !== 'check' || !found.marker) return null;
                return (
                  <span className={treeStyles.marker} data-change={found.change}>
                    {found.marker}
                  </span>
                );
              }}
            />
          </div>
          {search.rows.length > 0 && <KeyHints hints={RESULTS_KEY_HINTS} oneLine />}
        </div>
      )}
      <DownloadTreeView
        ref={treeRef}
        rows={rows}
        selected={selected}
        label={label}
        showsChanges={showsChanges}
        hidden={searching}
        className={frameClassName}
        onSelect={onSelect}
        onToggleExpanded={onToggleExpanded}
        onToggleChecked={onToggleChecked}
        onFocusField={searchable ? focusField : undefined}
        takesKeyboard={startsIn === 'tree'}
      />
    </>
  );
}
