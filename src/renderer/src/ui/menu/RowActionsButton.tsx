import { Ellipsis } from 'lucide-react';
import type { Ref } from 'react';
import type { MenuEntry } from '../../lib/actions';
import { ActionDropdownMenu } from './ActionDropdownMenu';
import styles from './RowActionsButton.module.css';

interface RowActionsButtonProps {
  /** The row's menu, the same its right click opens; built as the menu opens. */
  entries: MenuEntry[] | (() => MenuEntry[]);
  /** Opens and closes it from outside too (the keyboard, a right click); uncontrolled without it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where focus goes once the menu closes (a picker's filter, a table), instead of back to the button. */
  onCloseAutoFocus?: (event: Event) => void;
  /**
   * The key that opens the same menu from the list, for the tooltip: Tab in a picker (`rowActions`), Shift+F10 in a
   * table (`listContextMenu`). None where no list key opens it (a row focused on its own takes the menu key).
   */
  shortcut?: string;
  /** What it opens the actions of, for screen readers ("Actions for cs:156"); "Actions" without it. */
  label?: string;
  /**
   * Where it sits: over the end of the row's content, which fades under it (`overContent`: a picker's, a short list's
   * or a table's row); last among the row's own buttons, its room kept so they never move (`inline`: the shelves' Apply,
   * a repository's New workspace); or before an item's tags and status letter, which must stay readable, taking room only while
   * it shows (`beforeMarks`, through `RowActionsSlot`: Changes and every list of files).
   */
  place?: RowActionsPlace;
  ref?: Ref<HTMLButtonElement>;
}

export type RowActionsPlace = 'overContent' | 'inline' | 'beforeMarks';

/**
 * The "…" of a row in a list: it opens the row's own menu, the one its right click and the menu key open
 * (docs/architecture/lists.md "Row actions"). The row says when it shows, with `rowActionsShown`; over the content, it
 * takes no room and what's under it fades (`ROW_CONTENT`).
 */
export function RowActionsButton({ entries, open, onOpenChange, onCloseAutoFocus, shortcut, label = 'Actions', place = 'overContent', ref }: RowActionsButtonProps) {
  return (
    <ActionDropdownMenu entries={entries} open={open} onOpenChange={onOpenChange} onCloseAutoFocus={onCloseAutoFocus}>
      <button
        ref={ref}
        type="button"
        tabIndex={-1}
        className={place === 'overContent' ? styles.actions : `${styles.actions} ${styles.inline}`}
        data-place={place}
        aria-label={label}
        data-tip="Actions"
        data-tip-shortcut={shortcut}
        // The row picks or selects on a press and a click; its actions button must do neither.
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <Ellipsis size={15} />
      </button>
    </ActionDropdownMenu>
  );
}
