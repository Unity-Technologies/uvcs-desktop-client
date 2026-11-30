import { ChevronRight } from 'lucide-react';
import type { RowReveal } from '../../ui/table/rowReveal';
import type { TreeItem } from '@shared/domain/explorer';
import type { MenuEntry } from '../../lib/actions';
import type { SelectionState } from '../../lib/selection';
import { RelativeTime } from '../../ui/RelativeTime';
import { Spinner } from '../../ui/Spinner';
import { alternativeKeys } from '../../lib/shortcutRegistry';
import { isPlainKey, matchesShortcut } from '../../lib/shortcuts';
import { treeArrowMove } from '../../lib/treeArrowMove';
import type { Column, HeaderlessColumn } from '../../ui/table/column';
import { dateFilter, nameFilter } from '../../ui/table/columnFilterKinds';
import type { ColumnFilterTree } from '../../ui/table/columnFilters';
import { DataTable } from '../../ui/table/DataTable';
import { TableSkeleton } from '../../ui/table/TableSkeleton';
import { fileTreeArrowRows, indentOf, type FileTreeRow } from './fileTreeRows';
import { ItemIcon } from '../../components/ItemIcon';
import { ItemRow } from '../../components/ItemRow';
import { PathLabel } from '../../components/PathLabel';
import { ItemStatusMark } from '../../components/ItemStatusMark';
import { LockMark } from '../pendingChanges/locks/LockMark';
import { itemDecoration, type ItemDecoration } from './itemDecoration';
import type { ItemStatus } from './itemStatus';
import type { PendingLock } from '../pendingChanges/locks/pendingLocks';
import { isWorkspaceRoot } from './workspaceRoot';
import styles from './FileTreeTable.module.css';
import { iconTypeOf } from './xlinkItem';

/** Below this width the tree shows names only: a deep path's name needs the room more than its date. */
const MODIFIED_COLUMN_MIN_WIDTH = 420;

// Where each column sits, shared with the skeleton, so the tree keeps its header and widths as it loads.
const NAME_COLUMN = { id: 'name', header: 'Name' } as const;
const DATE_COLUMN = { id: 'date', header: 'Modified', width: 112, secondary: true, hideBelow: MODIFIED_COLUMN_MIN_WIDTH } as const;
const SKELETON_COLUMNS: HeaderlessColumn<FileTreeRow>[] = [NAME_COLUMN, DATE_COLUMN].map((column) => ({ ...column, render: () => null }));

/** Folders not unfolded, or still being listed, may hold what the column filters look for: they stay. */
const FILTER_TREE: ColumnFilterTree<FileTreeRow> = {
  depthOf: (row) => row.depth,
  isFolded: (row) => row.item.itemType === 'directory' && (!row.isExpanded || row.isLoading),
};

/** The tree while the workspace's root is read: its header over placeholder rows, at the real row height. */
export function FileTreeSkeleton() {
  return <TableSkeleton columns={SKELETON_COLUMNS} rowHeight={28} />;
}

/** Stable, so the table doesn't re-key every row on each render (a selection change). */
const rowKey = (row: FileTreeRow): string => row.item.path;

interface FileTreeTableProps {
  rows: FileTreeRow[];
  selection: SelectionState;
  onSelectionChange: (selection: SelectionState) => void;
  onToggleDirectory: (directory: string) => void;
  /** Double click or Enter on a file. */
  onOpenFile: (item: TreeItem) => void;
  contextMenu: (selected: TreeItem[]) => MenuEntry[];
  /** Pending status per item, for a workspace tree; without it the tree is a repository's, where nothing is pending. */
  statusOf?: (item: TreeItem) => ItemStatus | null;
  /** The lock on an item's pending change. */
  lockOf?: (item: TreeItem) => PendingLock | undefined;
  /** Marks directories that contain pending changes. */
  hasChangesInside?: (directory: string) => boolean;
  /** The file asked to be scrolled to, each time it is (`RowReveal`). */
  reveal?: RowReveal;
  /** Items cut to move elsewhere, shown ghosted. */
  isCut?: (item: TreeItem) => boolean;
  /** "/" in the tree: Go to file. */
  onGoToFile?: () => void;
}

/** A virtualized, lazily expanded file tree: each item's icon, badge and name, and when it last changed. */
export function FileTreeTable({
  rows,
  selection,
  onSelectionChange,
  onToggleDirectory,
  onOpenFile,
  contextMenu,
  statusOf,
  lockOf,
  hasChangesInside,
  reveal,
  isCut,
  onGoToFile,
}: FileTreeTableProps) {
  // Name and when it last changed: the rest (size, changeset, author, comment) is the selected item's, on its pane.
  const columns: Column<FileTreeRow>[] = [
    {
      ...NAME_COLUMN,
      filter: nameFilter((row) => row.item.name),
      render: (row) => (
        <NameCell
          row={row}
          decoration={itemDecoration(row.item, statusOf?.(row.item) ?? null)}
          lock={lockOf?.(row.item)}
          changesInside={hasChangesInside?.(row.item.path) ?? false}
          isCut={isCut?.(row.item) ?? false}
          onToggle={onToggleDirectory}
        />
      ),
    },
    {
      ...DATE_COLUMN,
      filter: dateFilter((row) => statusOf?.(row.item)?.onDisk?.date || row.item.date),
      render: (row) => {
        const date = statusOf?.(row.item)?.onDisk?.date || row.item.date;
        return date && <RelativeTime date={date} />;
      },
    },
  ];

  const onRowKeyDown = (event: React.KeyboardEvent, row: FileTreeRow, moveBy: (step: number) => void): void => {
    // ⌘P and ⌘F are the view's, anywhere in it; the tree adds Go to file's plain key (/), which a text field would type.
    if (onGoToFile && alternativeKeys('goToFile').some((key) => isPlainKey(key) && matchesShortcut(event.nativeEvent, key))) {
      event.preventDefault();
      onGoToFile();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const move = treeArrowMove(fileTreeArrowRows(rows), rows.indexOf(row), event.key);
    if (!move) return;
    event.preventDefault();
    if (move.kind === 'toggle') onToggleDirectory(row.item.path);
    else moveBy(move.step);
  };

  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={rowKey}
      selection={selection}
      onSelectionChange={onSelectionChange}
      onActivate={(row) => (row.item.itemType === 'directory' ? onToggleDirectory(row.item.path) : onOpenFile(row.item))}
      contextMenu={(selected) => contextMenu(selected.map((row) => row.item))}
      onRowKeyDown={onRowKeyDown}
      revealKey={reveal?.key}
      revealCount={reveal?.asked}
      rowHeight={28}
      filterTree={FILTER_TREE}
    />
  );
}

interface NameCellProps {
  row: FileTreeRow;
  decoration: ItemDecoration;
  lock?: PendingLock;
  changesInside: boolean;
  isCut: boolean;
  onToggle: (directory: string) => void;
}

/** The chevron, then the item as every list shows one (`ItemRow`): its lock and status letter at the end of the row. */
function NameCell({ row, decoration, lock, changesInside, isCut, onToggle }: NameCellProps) {
  const { item } = row;
  const isDirectory = item.itemType === 'directory';
  const { status, presence } = decoration;

  return (
    <span className={styles.name} style={{ paddingLeft: indentOf(row.depth) }} data-cut={isCut || undefined}>
      {isDirectory ? (
        <button
          className={styles.chevron}
          data-expanded={row.isExpanded}
          aria-label={row.isExpanded ? 'Collapse' : 'Expand'}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={() => onToggle(item.path)}
          tabIndex={-1}
        >
          {row.isLoading ? <Spinner size={10} /> : <ChevronRight size={13} />}
        </button>
      ) : (
        <span className={styles.chevronSpace} />
      )}
      <ItemRow
        icon={<ItemIcon itemType={iconTypeOf(item)} name={item.name} />}
        label={
          // Cut in the middle, as every path is, keeping the extension; the root is named by its workspace.
          <span className={styles.label} data-root={isWorkspaceRoot(item)}>
            <PathLabel path={isWorkspaceRoot(item) ? item.name : item.path} nameOnly fitContent />
          </span>
        }
        extras={
          <>
            {lock && <LockMark lock={lock} />}
          </>
        }
        status={<ItemStatusMark status={status} changesInside={changesInside && !isWorkspaceRoot(item)} />}
        presence={presence}
        deleted={status?.tone === 'deleted'}
      />
    </span>
  );
}
