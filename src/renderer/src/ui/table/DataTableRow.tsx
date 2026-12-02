import type { MouseEvent, ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import { ROW_CONTENT, rowActionsShown, type RowActionsShown } from '../../lib/rowMenu';
import { RowActionsSlotContext } from '../menu/RowActionsSlot';
import { cellText } from './cellText';
import { columnStyle, type HeaderlessColumn } from './column';
import type { RowActionsPlacement } from './rowActionsPlacement';
import styles from './DataTable.module.css';

interface DataTableRowProps<Row> {
  row: Row;
  /** The element id `aria-activedescendant` points at while the row is focused. */
  id: string;
  /** Its place among every row of the table, the header's row first (`aria-rowindex` counts from 1). */
  index: number;
  rowCount: number;
  columns: HeaderlessColumn<Row>[];
  /** Pixels from the top of the table's rows, where the virtual list places it. */
  top: number;
  height: number;
  selected: boolean;
  /** The rows above and below are selected too: the highlights join into one block. */
  joinsAbove: boolean;
  joinsBelow: boolean;
  focused: boolean;
  divided: boolean;
  onMouseDown: (event: MouseEvent) => void;
  onDoubleClick: () => void;
  /** Its "…" (`RowActionsButton`) in a table with a menu, and when it shows (`listRowActionsShown`). */
  actions?: ReactNode;
  actionsShown?: RowActionsShown | null;
  /** Where it goes (`rowActionsPlacementOf`). */
  actionsPlacement?: RowActionsPlacement;
}

/** One row of a `DataTable`: a cell per shown column, placed where the virtual list puts it. */
export function DataTableRow<Row>({ row, id, index, rowCount, columns, top, height, selected, joinsAbove, joinsBelow, focused, divided, onMouseDown, onDoubleClick, actions, actionsShown = null, actionsPlacement }: DataTableRowProps<Row>) {
  return (
    <div
      id={id}
      role="row"
      aria-rowindex={index + 2}
      aria-selected={selected}
      className={styles.row}
      data-selected={selected}
      data-joins-above={joinsAbove}
      data-joins-below={joinsBelow}
      data-focused={focused}
      data-divided={divided ? dividerPlace(index, rowCount) : undefined}
      style={{ top, height }}
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
      {...rowActionsShown(actions ? actionsShown : null)}
    >
      {columns.map((column) => (
        <div
          key={column.id}
          role="gridcell"
          className={classNames(styles.cell, column.secondary && styles.secondary, column.align === 'end' && styles.end)}
          style={columnStyle(column)}
          {...(actions && actionsPlacement?.place === 'overContent' && column.id === actionsPlacement.columnId ? ROW_CONTENT : {})}
        >
          {actions && column.id === actionsPlacement?.columnId ? cellWithActions(cellText(column.render(row)), actions, actionsPlacement.place) : cellText(column.render(row))}
        </div>
      ))}
      {actionsPlacement?.place === 'overContent' && actions}
    </div>
  );
}

/** Where a divided row sits, for its hairlines: one between rows and one under the last. */
function dividerPlace(index: number, rowCount: number): 'first' | 'between' | 'last' {
  if (index === rowCount - 1) return 'last';
  return index > 0 ? 'between' : 'first';
}


/**
 * The cell the "…" goes in: handed to its items, which place it before their marks (`beforeMarks`); at its end, its
 * content giving way (`inline`); or left as it is, the "…" lying over the row's end (`overContent`).
 */
function cellWithActions(content: ReactNode, actions: ReactNode, place: RowActionsPlacement['place']): ReactNode {
  switch (place) {
    case 'beforeMarks':
      return <RowActionsSlotContext.Provider value={actions}>{content}</RowActionsSlotContext.Provider>;
    case 'inline':
      return (
        <>
          <span className={styles.actionsCellContent}>{content}</span>
          {actions}
        </>
      );
    case 'overContent':
      return content;
  }
}
