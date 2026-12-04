import { ChevronRight, FileSearchCorner, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { FileTreeCell, RowGuidesContext, type RowGuides } from '../../components/FileTreeCell';
import { FindOptionToggles } from '../../components/FindOptionToggles';
import { ItemPathRow } from '../../components/ItemPathRow';
import { ListToolbar } from '../../components/ListToolbar';
import { SHORTCUTS, shortcutKeys } from '@shared/shortcuts/shortcutRegistry';
import { isMac } from '../../lib/platform';
import { hotkey } from '../../lib/shortcutRegistry';
import { matchesShortcut } from '../../lib/shortcuts';
import { singleSelection } from '../../lib/selection';
import { pluralize } from '../../lib/text';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { SegmentedControl } from '../../ui/SegmentedControl';
import type { HeaderlessColumn } from '../../ui/table/column';
import { DataTable } from '../../ui/table/DataTable';
import { findInFilesStatus, searchedShare } from './findInFilesSearch';
import { type ShownVersions, firstResultKey, lineNumberDigits, lineParts, MARKER_TIPS, type FindResultRow } from './findResultRows';
import type { FindInFilesPanel } from './useFindInFilesPanel';
import styles from './FindInFilesPane.module.css';
import { ROW_NAME } from '../../lib/rowMenu';
import { RowActionsSlot } from '../../ui/menu/RowActionsSlot';

/**
 * A row's height: a little more than the diff's 20px lines, which read too dense as a list scanned by eye, and less
 * than a list of files' 28px, which spread a file's lines apart.
 */
const ROW_HEIGHT = 24;

const ROW_GUIDES: RowGuides = { chevronColumn: false };

const SIDES: { value: ShownVersions; label: string; title: string }[] = [
  { value: 'both', label: 'Both', title: 'Lines in either version of each file' },
  { value: 'before', label: 'Before', title: 'Lines in the version before the change' },
  { value: 'after', label: 'After', title: 'Lines in the version after the change' },
];

/**
 * Find in files, in the column of the list it searches (a diff's files, the pending changes:
 * docs/features/find-in-files.md): the text searched and how, what the search found as it comes, each file as its list
 * shows it with its lines under it. Esc gives the column back to the list.
 */
export function FindInFilesPane({ panel }: { panel: FindInFilesPanel }) {
  const queryRef = useRef<HTMLInputElement>(null);
  const status = findInFilesStatus(panel.search, panel.files, panel.typed);
  const searching = panel.search.kind === 'searching';

  // The text searched for takes the keyboard as the pane opens, selected to type another.
  useEffect(() => {
    queryRef.current?.focus();
    queryRef.current?.select();
  }, []);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !shortcutKeys(SHORTCUTS.closeFindInFiles, isMac).some((key) => matchesShortcut(event.nativeEvent, key))) return;
    event.preventDefault();
    event.stopPropagation();
    panel.setOpen(false);
  };

  const resultsRef = useRef<HTMLDivElement>(null);

  // Enter searches; ↓ goes down into the results, on the first line found, as the palette's field goes into its list.
  const onQueryKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      panel.find();
      return;
    }
    const first = event.key === 'ArrowDown' ? firstResultKey(panel.rows) : null;
    if (first === null) return;
    event.preventDefault();
    panel.select(singleSelection(first));
    resultsRef.current?.querySelector<HTMLElement>('[data-main-focus]')?.focus();
  };

  // Each file and its lines as a tree's rows: its lines a level in, the guide down from its chevron as other trees draw it.
  const columns: HeaderlessColumn<FindResultRow>[] = [
    {
      id: 'result',
      header: 'Result',
      holdsRowActions: true,
      render: (row) => (
        <FileTreeCell depth={row.kind === 'file' ? 0 : 1} tree={false} folder={row.kind === 'file'}>
          {row.kind === 'file' ? <FileResult row={row} /> : <LineResult row={row} />}
        </FileTreeCell>
      ),
    },
  ];

  return (
    <div className={styles.pane} onKeyDown={onKeyDown} role="search" aria-label="Find in files" style={{ '--line-number-digits': lineNumberDigits(panel.files), '--result-row-height': `${ROW_HEIGHT}px` } as CSSProperties}>
      <ListToolbar>
        <div className={styles.form}>
          <div className={styles.header}>
            <span className={styles.title}>Find in files</span>
            <IconButton icon={<X size={14} />} label="Close" shortcut={hotkey('closeFindInFiles')} size="small" onClick={() => panel.setOpen(false)} />
          </div>
          <div className={styles.field}>
            <input
              ref={queryRef}
              className={styles.input}
              value={panel.query}
              onChange={(event) => panel.setQuery(event.target.value)}
              onKeyDown={onQueryKeyDown}
              placeholder="Search"
              aria-label="Text to find"
              spellCheck={false}
            />
            <FindOptionToggles className={styles.toggles} options={panel.options} onChange={panel.setOptions} />
          </div>
          <div className={styles.scope}>
            <SegmentedControl value={panel.shown} segments={SIDES} onChange={panel.setShown} small label="Lines to show" />
            <input
              className={`${styles.input} ${styles.fileTypes}`}
              value={panel.fileTypes}
              onChange={(event) => panel.setFileTypes(event.target.value)}
              onKeyDown={onQueryKeyDown}
              placeholder="File types: .cs, .html"
              aria-label="File types"
              spellCheck={false}
            />
          </div>
          {status && (
            <div className={styles.status} aria-live="polite">
              <span className={styles.statusText}>{status.text}</span>
              {status.note && <span className={styles.note}>{status.note}</span>}
              {searching && (
                <Button variant="ghost" size="small" className={styles.stop} onClick={panel.stop}>
                  Stop
                </Button>
              )}
            </div>
          )}
          {panel.search.kind === 'failed' && <div className={styles.failure}>{panel.search.message}</div>}
        </div>
      </ListToolbar>
      <div ref={resultsRef} className={styles.results}>
        {searching && <div className={styles.progress} style={{ width: `${searchedShare(panel.search) * 100}%` }} />}
        {panel.search.kind === 'idle' ? (
          <EmptyState icon={<FileSearchCorner size={22} />} title="Search every file" description={`Find text in the ${pluralize(panel.fileCount, 'file')} of ${panel.whose}. Press Enter to search.`} />
        ) : (
          <RowGuidesContext.Provider value={ROW_GUIDES}>
          <DataTable
            rows={panel.rows}
            columns={columns}
            rowKey={(row) => row.key}
            selection={panel.selection}
            onSelectionChange={panel.select}
            revealKey={panel.selection.anchor}
            rowHeight={ROW_HEIGHT}
            onRowPressed={(row) => row.kind === 'file' && panel.toggleFolded(row.path)}
            onRowKeyDown={(event, row) => panel.rowKey(row, event.key) && event.preventDefault()}
            hideHeader
            label="Lines found"
          />
          </RowGuidesContext.Provider>
        )}
      </div>
    </div>
  );
}

/** A file found, as its list shows it, with how many of its lines matched. */
function FileResult({ row }: { row: Extract<FindResultRow, { kind: 'file' }> }) {
  return (
    <div className={styles.fileRow}>
      <ChevronRight size={13} className={styles.chevron} data-folded={row.folded || undefined} />
      <ItemPathRow
        path={row.path}
        itemType={row.header?.itemType ?? 'file'}
        oldPath={row.header?.oldPath}
        status={row.header?.status}
        extras={<span className={styles.count}>{row.count}</span>}
      />
    </div>
  );
}

/**
 * A line found, drawn as the diff draws its lines (`FindInFilesPane.module.css`): the change bar, its numbers before and
 * after (a dot in a version it isn't in) and its tint for a line in one version only, its tooltip saying which, then
 * its text with the matches marked.
 */
function LineResult({ row }: { row: Extract<FindResultRow, { kind: 'line' }> }) {
  const { numbers } = row;
  return (
    <div className={styles.lineRow} data-marker={row.marker ?? undefined} data-follows={row.followsAbove || undefined} data-tip={row.marker ? MARKER_TIPS[row.marker] : undefined}>
      {numbers.columns === 2 ? (
        <>
          <span className={styles.number} data-side="before">
            {numbers.before ?? '·'}
          </span>
          <span className={styles.number} data-side="after">
            {numbers.after ?? '·'}
          </span>
        </>
      ) : (
        <span className={styles.number} data-side={row.match.side} data-last>
          {numbers.line}
        </span>
      )}
      <span className={styles.text} {...ROW_NAME}>
        {lineParts(row.match).map((part, i) =>
          part.matched ? (
            <mark key={i} className={styles.match}>
              {part.text}
            </mark>
          ) : (
            part.text
          ),
        )}
      </span>
      <span className={styles.lineEnd}>
        <RowActionsSlot />
      </span>
    </div>
  );
}

/** The button that opens Find in files, on the filter bar of the list it takes the place of. */
export function FindInFilesButton({ onClick }: { onClick: () => void }) {
  return <IconButton icon={<FileSearchCorner size={14} />} label="Find in files" shortcut={hotkey('findInFiles')} onClick={onClick} />;
}
