import { createContext, useContext, type ReactNode } from 'react';
import styles from './RowActionsButton.module.css';

/** The row's "…" (`RowActionsButton`) while the row has one, for the slot inside its content that places it. */
export const RowActionsSlotContext = createContext<ReactNode>(null);

/**
 * Where a list of files places a row's "…": first in the box holding an item's tags and status letter (`ItemRow`) or a
 * group's count. On hover it lies just left of that box, over the end of the name (`ROW_NAME`), which fades under it,
 * so nothing moves as the pointer passes; on the selected row it takes its room there, the name giving way. The tags
 * and status stay readable and in place (docs/architecture/lists.md "Row actions"). Nothing outside a row that has one.
 */
export function RowActionsSlot() {
  const actions = useContext(RowActionsSlotContext);
  return actions ? <span className={styles.slot}>{actions}</span> : null;
}
