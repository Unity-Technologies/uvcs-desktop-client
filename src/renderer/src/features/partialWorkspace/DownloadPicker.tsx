import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TAKES_ESCAPE } from '../../lib/modalDialog';
import { classNames } from '../../lib/classNames';
import type { CheckState } from '../../ui/Checkbox';
import { HighlightQuery } from '../../ui/Highlight';
import { KeyHints } from '../../ui/KeyHints';
import { SearchField } from '../../ui/SearchField';
import { Spinner } from '../../ui/Spinner';
import { searchesFor, type RepositoryFileSearchView } from '../repositoryFiles/repositoryFileSearch';
import { fieldKeyAction, FOUND_KEY_HINTS, keyboardStartsIn, type PickerKey } from './downloadPickerKeys';
import type { DownloadTree, DownloadedChoices } from './downloadSelection';
import type { DownloadRow } from './downloadTree';
import { DownloadTreeView } from './DownloadTreeView';
import { CAPPED_NOTE, foundTreeBodyOf, foundTreeOf, foundTreeViewFor, type FoundTreeView } from './foundTree';
import styles from './DownloadPicker.module.css';

interface DownloadPickerProps {
  /** What the tree is for, to screen readers. */
  label: string;
  /** The whole tree's rows (`downloadRows`), and what they're built from, which the tree a search shows is built from too. */
  rows: readonly DownloadRow[];
  tree: DownloadTree;
  choices: DownloadedChoices;
  failures: ReadonlyMap<string, string>;
  selected: string;
  /** Whether the search field shows: only once there's a tree to search. */
  searchable: boolean;
  /** Opened on an item (Files' menu): the keyboard starts in the tree, on it (`keyboardStartsIn`). */
  opensOnItem?: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  /** What the search found, by words (`PathMatching`), as `repositoryFileSearchView` tells it. */
  search: RepositoryFileSearchView;
  /** Sizes the tree's frame and the search's alike, so the dialog keeps its size whichever shows. */
  frameClassName: string;
  onSelect: (path: string) => void;
  onToggleExpanded: (path: string) => void;
  onToggleChecked: (path: string) => void;
  /** A row of the tree a search shows ticked: the folders above it have to be read too. */
  onToggleFound: (path: string, shown: CheckState) => void;
  /** Shows a found item in the whole tree: the folders above it open, and it selected. */
  onReveal: (path: string) => void;
}

function pickerKey(event: KeyboardEvent): PickerKey {
  return { key: event.key, modified: event.metaKey || event.ctrlKey || event.altKey };
}

/**
 * A repository's tree to tick what a workspace downloads, with a search above it that finds an item anywhere. While
 * searching, the tree shows only what it found and the folders above (`foundTreeOf`), the words marked; Esc, the
 * field's ×, or Enter on a row goes back to the whole tree as it was left. The keyboard moves between the field and
 * the tree (`downloadPickerKeys`): while typing no row is active, and ↓ activates the tree's first.
 */
export function DownloadPicker(props: DownloadPickerProps) {
  const { label, rows, tree, choices, failures, selected, searchable, opensOnItem = false, query, onQueryChange, search, frameClassName } = props;
  const { onSelect, onToggleExpanded, onToggleChecked, onToggleFound, onReveal } = props;
  const [startsIn] = useState(() => keyboardStartsIn({ searchable, opensOnItem }));
  const [treeFocusAsked, setTreeFocusAsked] = useState(0);
  const [keptFoundView, setFoundView] = useState<FoundTreeView>();
  const fieldRef = useRef<HTMLInputElement>(null);
  const foundRef = useRef<{ focus: () => void }>(null);
  const treeRef = useRef<{ focus: () => void }>(null);
  const searching = searchable && searchesFor(query);
  const foundView = foundTreeViewFor(keptFoundView, query);
  const found = foundTreeOf({
    query,
    found: search.rows.map(({ path, itemType, xlink, xlinksAbove }) => ({ path, isDirectory: itemType === 'directory', ...(xlink && { xlink }), ...(xlinksAbove && { xlinksAbove }) })),
    tree,
    choices,
    failures,
    collapsed: foundView.collapsed,
  });
  const body = foundTreeBodyOf(search, found);
  const changeFoundView = (change: Partial<FoundTreeView>): void => setFoundView({ ...foundView, ...change });

  // The whole tree takes the keyboard once it shows again: it stays mounted while a search shows (hidden).
  useEffect(() => {
    if (treeFocusAsked > 0) treeRef.current?.focus();
  }, [treeFocusAsked]);

  const backToTree = (): void => {
    onQueryChange('');
    setTreeFocusAsked((asked) => asked + 1);
  };
  const reveal = (path: string): void => {
    onReveal(path);
    backToTree();
  };
  // Esc from the tree a search shows: the search empties, the whole tree shows as it was left, and the keyboard goes to
  // the field, so typing searches again and ↓ goes into the tree.
  const backToField = (): void => {
    onQueryChange('');
    fieldRef.current?.focus();
  };
  const focusField = ({ typed, deselect }: { typed?: string; deselect?: boolean }): void => {
    if (typed !== undefined) onQueryChange(query + typed);
    if (deselect && searching) changeFoundView({ selected: '' });
    else if (deselect) onSelect('');
    fieldRef.current?.focus();
  };
  const focusList = (select: string | undefined): void => {
    if (searching) {
      if (select !== undefined) changeFoundView({ selected: select });
      return foundRef.current?.focus();
    }
    if (select !== undefined) onSelect(select);
    treeRef.current?.focus();
  };

  const onFieldKeyDown = (event: KeyboardEvent): void => {
    const action = fieldKeyAction(pickerKey(event), { rows: searching ? found.rows : rows, selected: searching ? foundView.selected : selected });
    if (!action) return;
    event.preventDefault();
    focusList(action.select);
  };

  const toggleCollapsed = (path: string): void => {
    const collapsed = new Set(foundView.collapsed);
    if (!collapsed.delete(path)) collapsed.add(path);
    changeFoundView({ collapsed });
  };

  return (
    <>
      {searchable && (
        <div className={styles.search} {...(searching ? TAKES_ESCAPE : {})}>
          <SearchField
            ref={fieldRef}
            value={query}
            onChange={onQueryChange}
            onKeyDown={onFieldKeyDown}
            placeholder="Find files and folders by name"
            width="100%"
            clearable
            autoFocus={startsIn === 'field'}
          />
        </div>
      )}
      {searching && (
        <div className={classNames(styles.found, frameClassName)} {...TAKES_ESCAPE}>
          {body.kind === 'loading' && (
            <div className={styles.message}>
              <Spinner size={14} />
            </div>
          )}
          {body.kind === 'note' && <div className={styles.message}>{body.text}</div>}
          {body.kind === 'rows' && (
            <>
              <HighlightQuery query={query}>
                <DownloadTreeView
                  ref={foundRef}
                  rows={body.rows}
                  selected={foundView.selected}
                  label="Files and folders found"
                  className={styles.foundTree}
                  framed={false}
                  onSelect={(path) => changeFoundView({ selected: path })}
                  onToggleExpanded={toggleCollapsed}
                  onToggleChecked={onToggleFound}
                  onFocusField={focusField}
                  found={{ onReveal: reveal, onClearSearch: (focus) => (focus === 'field' ? backToField() : backToTree()) }}
                />
              </HighlightQuery>
              {body.capped && <div className={styles.capped}>{CAPPED_NOTE}</div>}
              <KeyHints hints={FOUND_KEY_HINTS} oneLine />
            </>
          )}
        </div>
      )}
      <HighlightQuery query="">
        <DownloadTreeView
          ref={treeRef}
          rows={rows}
          selected={selected}
          label={label}
          hidden={searching}
          className={frameClassName}
          onSelect={onSelect}
          onToggleExpanded={onToggleExpanded}
          onToggleChecked={onToggleChecked}
          onFocusField={searchable ? focusField : undefined}
          takesKeyboard={startsIn === 'tree'}
        />
      </HighlightQuery>
    </>
  );
}
