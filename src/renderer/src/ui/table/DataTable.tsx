import { useVirtualizer } from '@tanstack/react-virtual';
import { useNewValuesEffect } from '../../lib/useNewValuesEffect';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { MenuEntry } from '../../lib/actions';
import { focusAs, ringsOnClickFocus } from '../../lib/focusRing';
import { MAIN_FOCUS } from '../../lib/mainFocus';
import { useRowMenuClosedOffScreen } from '../../lib/useRowMenuClosedOffScreen';
import { holdBackMenuKeyRelease, isListMenuKey, openContextMenuOf, listRowActionsShown, rowShowingSelectionActions, selectionForRowActions, type RowActionsShown } from '../../lib/rowMenu';
import { hotkey } from '../../lib/shortcutRegistry';
import { isModPressed } from '../../lib/shortcuts';
import { focusedKeyOf, selectionWithout, selectOnArrow, selectOnClick, type SelectionState } from '../../lib/selection';
import { ActionContextMenu } from '../menu/ActionContextMenu';
import { RowActionsButton, type RowActionsPlace } from '../menu/RowActionsButton';
import { NoMatches } from '../NoMatches';
import { anchorRevealStep, selectionSetWhileHidden } from './anchorReveal';
import type { ActionsColumn, Column, ColumnFilter, HeaderlessColumn } from './column';
import {
  columnFilterOptions,
  hiddenRowKeys,
  isFilteringColumns,
  NO_COLUMN_FILTERS,
  rowsShownByColumnFilters,
  withColumnValues,
  type ColumnFilters,
  type ColumnFilterTree,
} from './columnFilters';
import { DataTableHeader } from './DataTableHeader';
import { noMatchesNoun, tableNoticeOf } from './tableNotice';
import { DataTableRow } from './DataTableRow';
import { placeOfRow, rowAtPlace, separatorIndexOf } from './tableSeparator';
import { rowsPerPage, selectionStep } from './tableKeys';
import { useKeepRowSelected } from './useKeepRowSelected';
import { useSortedRows, type TableSort } from './useSortedRows';
import { useTableWidth } from './useTableWidth';
import { visibleColumns } from './visibleColumns';
import { rowActionsPlacementOf } from './rowActionsPlacement';
import styles from './DataTable.module.css';

/**
 * A table with column titles filters by each column (`Column.filter`) but a column of buttons; only one without titles
 * (a single self-explaining column) has columns that don't.
 */
type DataTableColumns<Row> =
  | {
      columns: (Column<Row> | ActionsColumn<Row>)[];
      /** Hides the column titles from sight (screen readers still get them), for a single self-explaining column. */
      hideHeader?: false;
    }
  | { columns: HeaderlessColumn<Row>[]; hideHeader: true };

type DataTableProps<Row> = DataTableOptions<Row> & DataTableColumns<Row>;

interface DataTableOptions<Row> {
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  selection: SelectionState;
  onSelectionChange: (selection: SelectionState) => void;
  /** Double click or Enter. */
  onActivate?: (row: Row) => void;
  contextMenu?: (selectedRows: Row[]) => MenuEntry[];
  rowHeight?: number;
  initialSort?: TableSort;
  /** After a plain click (no Shift, no ⌘/Ctrl) selects a row: a tree's folder opens or closes on it. */
  onRowPressed?: (row: Row) => void;
  /**
   * Keys the table does not handle itself (e.g. ←/→ to collapse or expand a tree row); `moveBy` moves the selection like
   * the arrows, through `shownRows`: the rows in their order, without those the column filters hide.
   */
  onRowKeyDown?: (event: KeyboardEvent, focusedRow: Row, moveBy: (step: number) => void, shownRows: readonly Row[]) => void;
  /** J and K move like ↓ and ↑, for lists read one row after another (e.g. reviewing files). */
  letterMoves?: boolean;
  /** Scrolls this row into view (centered) whenever it changes, e.g. after revealing a search result. */
  revealKey?: string | null;
  /**
   * Counts the times `revealKey` was asked for (`RowReveal`): the same row asked for again shows again, while the view
   * showing again doesn't scroll the table back to it.
   */
  revealCount?: number;
  /** Selects a row whenever no shown row is selected (the first, or the one that took the place of a selected row that went away), so a details panel next to the table always has something to show. */
  selectFirstRow?: boolean;
  /** What the rows are, for screen readers (e.g. "Changesets"). */
  label?: string;
  /** Rows as a list of entries, for tall rows of several lines in a list without column titles: each fills the width, with a hairline between. */
  divided?: boolean;
  /** Stands for the rows while there are none (a filter's "No matching …"), under the column titles, which stay. */
  empty?: ReactNode;
  /**
   * A line with words between two rows, before the row of `beforeKey`, as tall as a row: no row itself, the keys and
   * the selection go past it (a review's "Reviewed by you"). None while that row isn't shown.
   */
  separator?: { beforeKey: string; content: ReactNode };
  /** The rows are a tree, flattened: the column filters keep the rows leading to what they show (`ColumnFilterTree`). */
  filterTree?: ColumnFilterTree<Row>;
}

/** The room above the first row and below the last of a list without column titles: `--space-1`. */
const HEADERLESS_INSET = 4;

/**
 * The app's list of rows: sortable columns, the selection of a desktop list (click, ⌘/Ctrl, Shift, the arrows,
 * PageUp/PageDown, Home/End, ⌘A), Enter or a double click to open, the rows' context menu, and a filter in each column's
 * title (`ColumnFilterButton`), kept while the table is mounted. With a context menu, the selected row shows a "…" that
 * opens it too (`rowShowingSelectionActions`). Only the rows in view are rendered, so it takes any
 * number of them. It is a `grid` whose focused row is its `aria-activedescendant`.
 */
export function DataTable<Row>({
  rows,
  columns,
  rowKey,
  selection,
  onSelectionChange,
  onActivate,
  contextMenu,
  rowHeight = 30,
  initialSort,
  onRowPressed,
  onRowKeyDown,
  letterMoves = false,
  revealKey,
  revealCount,
  selectFirstRow = false,
  label,
  hideHeader = false,
  divided = false,
  empty,
  separator,
  filterTree,
}: DataTableProps<Row>) {
  const rowIdPrefix = useId();
  const rowId = (index: number): string => `${rowIdPrefix}-${index}`;
  const viewportRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  // The row keyboard moves go from; until one is moved to, the selection's anchor (e.g. a selection kept from an earlier visit).
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(NO_COLUMN_FILTERS);
  // Read once per pass, so every row's date falls in the same day.
  const filteredRows = useMemo(() => rowsShownByColumnFilters(rows, columns, columnFilters, new Date(), filterTree), [rows, columns, columnFilters, filterTree]);
  const { sortedRows, sort, toggleSort } = useSortedRows(filteredRows, columns, initialSort);
  const tableWidth = useTableWidth(tableRef, columns.some((column) => column.hideBelow));
  const shownColumns = visibleColumns(columns, tableWidth, columnFilters);

  const orderedKeys = useMemo(() => sortedRows.map(rowKey), [sortedRows, rowKey]);
  const rowsByKey = useMemo(() => new Map(sortedRows.map((row) => [rowKey(row), row])), [sortedRows, rowKey]);
  const isShown = (key: string): boolean => rowsByKey.has(key);
  const focused = focusedKeyOf(focusedKey, selection, isShown);
  const [actionsMenuFor, setActionsMenuFor] = useState<string | null>(null);
  const actionsRowKey = contextMenu ? rowShowingSelectionActions(selection, focused, actionsMenuFor) : null;
  const focusedIndex = focused === null ? -1 : orderedKeys.indexOf(focused);
  const separatorIndex = separatorIndexOf(orderedKeys, separator?.beforeKey);

  // Without column titles, plain rows keep off the edges above and below them, as Changes' do; the virtualizer owns
  // that room, so scrolling a row into view still shows it whole.
  const inset = hideHeader && !divided ? HEADERLESS_INSET : 0;
  const virtualizer = useVirtualizer({
    count: sortedRows.length + (separatorIndex === -1 ? 0 : 1),
    getScrollElement: () => viewportRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
    paddingStart: inset,
    paddingEnd: inset,
  });

  /** Scrolls a shown row into view; false when it isn't shown (yet). */
  const reveal = (key: string | null): boolean => {
    const index = key ? orderedKeys.indexOf(key) : -1;
    const viewport = viewportRef.current;
    if (index === -1 || !viewport) return false;
    const place = placeOfRow(index, separatorIndex);
    const top = place * rowHeight;
    const inView = top >= viewport.scrollTop && top + rowHeight <= viewport.scrollTop + viewport.clientHeight;
    // A row out of view lands in the middle: context around it, and room for the layout above to settle (a header loading).
    if (!inView) virtualizer.scrollToIndex(place, { align: 'center' });
    return true;
  };

  // Only when the requested row changes (or appears), not on every re-render of the rows, nor as the view shows again.
  useNewValuesEffect(() => void reveal(revealKey ?? null), [revealKey, revealCount, orderedKeys.length]);

  // A selection kept from an earlier visit shows once its row is in; so does one made while the view was hidden, kept
  // mounted (`selectionSetWhileHidden`), as the view shows again and runs its effects: this one first.
  const revealedAnchor = useRef(false);
  const selectionNow = useRef(selection);
  selectionNow.current = selection;
  const selectionWhenHidden = useRef<SelectionState | undefined>(undefined);
  useEffect(() => {
    if (selectionSetWhileHidden(selectionWhenHidden.current, selectionNow.current)) revealedAnchor.current = false;
    return () => {
      selectionWhenHidden.current = selectionNow.current;
    };
  }, []);
  useEffect(() => {
    const step = anchorRevealStep(orderedKeys.length, revealedAnchor.current);
    if (step === 'forget') revealedAnchor.current = false;
    else if (step === 'reveal') revealedAnchor.current = reveal(selection.anchor);
  }, [orderedKeys.length]);

  useKeepRowSelected({ enabled: selectFirstRow, orderedKeys, isShown, selection, onSelectionChange, focusRow: setFocusedKey });

  const selectedRows = (): Row[] => orderedKeys.filter((key) => selection.selected.has(key)).map((key) => rowsByKey.get(key)!);

  const moveBy = (step: number, extend: boolean): void => {
    const moved = selectOnArrow(selection, orderedKeys, step, extend, focused);
    if (!moved) return;
    setFocusedKey(moved.focused);
    onSelectionChange(moved.state);
    virtualizer.scrollToIndex(placeOfRow(orderedKeys.indexOf(moved.focused), separatorIndex));
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = selectionStep(event, { pageRows: rowsPerPage(viewportRef.current?.clientHeight ?? 0, rowHeight), letterMoves });
    if (step !== undefined) {
      event.preventDefault();
      moveBy(step, event.shiftKey);
    } else if (event.key === 'Enter' && focused && onActivate) {
      onActivate(rowsByKey.get(focused)!);
    } else if (event.key === 'a' && isModPressed(event)) {
      event.preventDefault();
      onSelectionChange({ selected: new Set(orderedKeys), anchor: orderedKeys[0] ?? null });
    } else if (contextMenu && focusedIndex !== -1 && isListMenuKey(event)) {
      // The menu's trigger is the rows' viewport, which the keyboard's own context-menu event (sent to the focused
      // table) never reaches.
      event.preventDefault();
      openContextMenuOf(document.getElementById(rowId(focusedIndex)));
    } else {
      const focusedRow = rowsByKey.get(focused ?? '');
      if (focusedRow) onRowKeyDown?.(event, focusedRow, (step) => moveBy(step, false), sortedRows);
    }
  };

  const onRowMouseDown = (key: string, event: MouseEvent): void => {
    // Right-clicking inside the selection keeps it, so the context menu acts on all selected rows.
    if (event.button === 2 && selection.selected.has(key)) return;
    // Shift+click and Cmd/Ctrl+click would focus the table ringed (`ringsOnClickFocus`): it focuses ringless instead,
    // and the click selects no text.
    if (ringsOnClickFocus(event) && tableRef.current) {
      event.preventDefault();
      focusAs(tableRef.current, 'pointer');
    }
    setFocusedKey(key);
    onSelectionChange(selectOnClick(selection, key, orderedKeys, { shift: event.shiftKey, toggle: isModPressed(event) }));
    if (event.button === 0 && !event.shiftKey && !isModPressed(event)) onRowPressed?.(rowsByKey.get(key)!);
  };

  // A row the filter hides leaves the selection, so the views beside the list never act on what isn't shown.
  const changeColumnFilter = (columnId: string, checked: readonly string[]): void => {
    const filters = withColumnValues(columnFilters, columnId, checked);
    setColumnFilters(filters);
    const kept = selectionWithout(selection, hiddenRowKeys(rows, rowsShownByColumnFilters(rows, columns, filters, new Date(), filterTree), rowKey));
    if (kept !== selection) onSelectionChange(kept);
  };

  // The selection's menu, the one a right click and Shift+F10 open, from the "…" on the selected row; closing it gives
  // the keys back to the table.
  const rowActions = (key: string, menu: (selectedRows: Row[]) => MenuEntry[], place: RowActionsPlace): ReactNode => (
    <RowActionsButton
      entries={() => menu(selectedRows())}
      open={actionsMenuFor === key}
      onOpenChange={(open) => {
        const selected = open ? selectionForRowActions(selection, key) : null;
        if (selected) {
          setFocusedKey(key);
          onSelectionChange(selected);
        }
        setActionsMenuFor(open ? key : null);
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (tableRef.current) focusAs(tableRef.current, 'pointer');
      }}
      shortcut={hotkey('listContextMenu')}
      place={place}
    />
  );

  const actionsPlacement = rowActionsPlacementOf(shownColumns);
  const keepsActionsColumn = !!contextMenu && actionsPlacement?.place === 'ownColumn';
  const renderedKeys = virtualizer.getVirtualItems().flatMap(({ index: place }) => {
    const index = rowAtPlace(place, separatorIndex);
    return index === null ? [] : [orderedKeys[index]!];
  });
  useRowMenuClosedOffScreen(actionsMenuFor, renderedKeys, () => setActionsMenuFor(null));
  const isSelectedAt = (index: number): boolean => selection.selected.has(orderedKeys[index] ?? '');
  const body = (
    <div ref={viewportRef} className={styles.viewport}>
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map(({ index: place, start }) => {
          const index = rowAtPlace(place, separatorIndex);
          if (index === null) {
            return (
              <div key="separator" role="presentation" className={styles.separator} style={{ top: start, height: rowHeight }}>
                {separator?.content}
              </div>
            );
          }
          const key = orderedKeys[index]!;
          const row = sortedRows[index]!;
          const selected = isSelectedAt(index);
          const actionsShown: RowActionsShown | null = contextMenu ? listRowActionsShown(key === actionsRowKey) : null;
          return (
            <DataTableRow
              key={key}
              row={row}
              id={rowId(index)}
              index={index}
              rowCount={sortedRows.length}
              columns={shownColumns}
              top={start}
              height={rowHeight}
              selected={selected}
              joinsAbove={selected && index !== separatorIndex && isSelectedAt(index - 1)}
              joinsBelow={selected && index + 1 !== separatorIndex && isSelectedAt(index + 1)}
              focused={key === focused}
              divided={divided}
              onMouseDown={(event) => onRowMouseDown(key, event)}
              onDoubleClick={() => onActivate?.(row)}
              actions={actionsShown && contextMenu && actionsPlacement ? rowActions(key, contextMenu, actionsPlacement.place) : undefined}
              actionsShown={actionsShown}
              actionsPlacement={actionsPlacement}
            />
          );
        })}
      </div>
    </div>
  );

  // No rows to move through: the column titles over the notice, a plain table rather than the grid, whose keys are for
  // rows. Still the table's element, so its width keeps being watched (`useTableWidth`) for when the rows come back.
  const header = (
    <DataTableHeader
      columns={shownColumns}
      sort={sort}
      onSort={toggleSort}
      filters={columnFilters}
      onFilterChange={changeColumnFilter}
      filterOptions={(columnId, filter: ColumnFilter<Row>) => columnFilterOptions(rows, filter, new Date(), columnFilters[columnId])}
      hidden={hideHeader}
    />
  );
  const noticeKind = tableNoticeOf({ rowCount: rows.length, shownCount: sortedRows.length, filteringColumns: isFilteringColumns(columnFilters) });
  const notice =
    noticeKind === 'empty' ? empty
    : noticeKind === 'noMatches' ? <NoMatches noun={noMatchesNoun(label)} onClear={() => setColumnFilters(NO_COLUMN_FILTERS)} />
    : undefined;

  if (notice) {
    return (
      <div ref={tableRef} className={styles.table} role="table" aria-label={label} data-actions-column={keepsActionsColumn || undefined}>
        {header}
        {notice}
      </div>
    );
  }

  return (
    <div
      ref={tableRef}
      className={styles.table}
      data-divided={divided || undefined}
      data-actions-column={keepsActionsColumn || undefined}
      tabIndex={0}
      role="grid"
      aria-label={label}
      aria-rowcount={sortedRows.length + 1}
      aria-colcount={shownColumns.length}
      aria-multiselectable
      aria-activedescendant={focusedIndex === -1 ? undefined : rowId(focusedIndex)}
      onKeyDown={onKeyDown}
      onKeyUp={holdBackMenuKeyRelease}
      {...MAIN_FOCUS}
    >
      {header}
      {contextMenu ? <ActionContextMenu entries={() => contextMenu(selectedRows())}>{body}</ActionContextMenu> : body}
    </div>
  );
}
