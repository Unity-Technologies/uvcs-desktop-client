import { ChevronRight } from 'lucide-react';
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react';
import { ItemIcon } from '../../components/ItemIcon';
import { ItemRow } from '../../components/ItemRow';
import { Checkbox, type CheckState } from '../../ui/Checkbox';
import { Highlight } from '../../ui/Highlight';
import { Spinner } from '../../ui/Spinner';
import { classNames } from '../../lib/classNames';
import { foundKeyAction, rowActiveOnFocus, treeKeyAction, type FoundKeyAction } from './downloadPickerKeys';
import type { DownloadRow } from './downloadTree';
import styles from './DownloadTreeView.module.css';

interface DownloadTreeViewProps {
  rows: readonly DownloadRow[];
  selected: string;
  /** What the tree is for, to screen readers. */
  label: string;
  /** Kept mounted but out of sight (a search's results stand in its place), so it keeps its scroll and selection. */
  hidden?: boolean;
  /** Sizes the tree's frame: the dialog it's in says how tall. */
  className?: string;
  onSelect: (path: string) => void;
  onToggleExpanded: (path: string) => void;
  /** An item ticked or unticked, with the checkbox its row shows. */
  onToggleChecked: (path: string, shown: CheckState) => void;
  /** The tree has the keyboard as it shows (`keyboardStartsIn`). */
  takesKeyboard?: boolean;
  /**
   * The search field above the tree takes the keyboard back: ↑ on the first row, which leaves no row active
   * (`deselect`), or a letter typed (`typed`).
   */
  onFocusField?: (back: { typed?: string; deselect?: boolean }) => void;
  /**
   * Given, the tree is the one a search shows (`foundKeyAction`): Enter shows the selected row in the whole tree, and
   * Esc goes back to it.
   */
  found?: { onReveal: (path: string) => void; onClearSearch: () => void };
  /** Draws its own frame; a tree inside another frame (a search's, with its keys under it) doesn't. */
  framed?: boolean;
}

/**
 * A repository's files and folders with a checkbox each, to pick what a workspace downloads: rows from `downloadRows`,
 * or from `foundTreeOf` for what a search found, a desktop tree's keys (`treeKeyAction`). Names mark the words of the
 * surrounding `HighlightQuery`. The selection stays in sight as the keyboard moves it. Its ref focuses it.
 */
export const DownloadTreeView = forwardRef<{ focus: () => void }, DownloadTreeViewProps>(function DownloadTreeView(
  { rows, selected, label, hidden, className, onSelect, onToggleExpanded, onToggleChecked, onFocusField, takesKeyboard = false, found, framed = true },
  ref,
) {
  const treeRef = useRef<HTMLDivElement>(null);
  // Whether the pointer is giving the tree focus: set as it goes down, read as focus arrives (`rowActiveOnFocus`).
  const pointerFocus = useRef(false);
  useImperativeHandle(ref, () => ({ focus: () => treeRef.current?.focus() }), []);
  const treeId = useId();
  const rowId = (index: number) => `${treeId}-${index}`;
  const selectedIndex = rows.findIndex((row) => row.path === selected);

  // A div's `autoFocus` does nothing in React, so the tree takes the keyboard itself, once, as it shows.
  const [focusesAsItShows] = useState(takesKeyboard);
  useEffect(() => {
    if (focusesAsItShows) treeRef.current?.focus();
  }, [focusesAsItShows]);

  // The selection moved by the keyboard stays in sight in a tree taller than the dialog.
  useEffect(() => {
    treeRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected, selectedIndex, hidden]);

  const onKeyDown = (event: KeyboardEvent): void => {
    const pressed = { key: event.key, modified: event.metaKey || event.ctrlKey || event.altKey };
    const outcome: FoundKeyAction | undefined = found ? foundKeyAction(pressed, rows, selected) : treeKeyAction(pressed, rows, selected, onFocusField !== undefined);
    if (!outcome) return;
    event.preventDefault();
    if ('focusField' in outcome) return onFocusField?.({ typed: outcome.typed, deselect: outcome.deselect });
    if ('reveal' in outcome) return found?.onReveal(outcome.reveal);
    if ('clearSearch' in outcome) return found?.onClearSearch();
    if (outcome.select !== undefined) onSelect(outcome.select);
    if (outcome.expand !== undefined) onToggleExpanded(outcome.expand);
    if (outcome.check !== undefined) onToggleChecked(outcome.check, rows.find((row) => row.path === outcome.check)?.check ?? false);
  };

  return (
    <div
      ref={treeRef}
      hidden={hidden}
      className={classNames(styles.tree, !framed && styles.unframed, className)}
      role="tree"
      aria-label={label}
      aria-activedescendant={selectedIndex >= 0 ? rowId(selectedIndex) : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      // Never the keyboard with no row showing it: the first row is activated as the tree takes it, unless a click gave
      // it focus, which makes the row clicked active.
      onPointerDown={() => (pointerFocus.current = true)}
      onFocus={(event) => {
        const byPointer = pointerFocus.current;
        pointerFocus.current = false;
        const active = event.target === event.currentTarget ? rowActiveOnFocus(rows, selected, { byPointer }) : undefined;
        if (active !== undefined) onSelect(active);
      }}
      onBlur={() => (pointerFocus.current = false)}
    >
      {rows.map((row, index) => {
        return (
          <div
            key={row.path}
            id={rowId(index)}
            role="treeitem"
            aria-selected={row.path === selected}
            aria-expanded={row.expandable ? row.expanded : undefined}
            aria-checked={row.check}
            className={styles.row}
            style={{ paddingInlineStart: `calc(${row.level} * var(--space-4) + var(--space-1))` }}
            onClick={() => onSelect(row.path)}
            onDoubleClick={() => row.expandable && onToggleExpanded(row.path)}
          >
            {row.expandable ? (
              <button
                type="button"
                className={styles.chevron}
                data-expanded={row.expanded}
                aria-label={row.expanded ? 'Collapse' : 'Expand'}
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleExpanded(row.path);
                }}
              >
                <ChevronRight size={13} />
              </button>
            ) : (
              <span className={styles.chevronSpace} />
            )}
            <Checkbox checked={row.check} focusable={false} ariaLabel={row.name} onChange={() => onToggleChecked(row.path, row.check)} />
            <ItemRow icon={<ItemIcon itemType={row.iconType} name={row.name} />} label={<span className={styles.name}><Highlight text={row.name} /></span>} />
            {row.marker && (
              <span className={styles.marker} data-change={row.change}>
                {row.marker}
              </span>
            )}
            {row.note === 'loading' && <Spinner size={12} />}
            {row.note === 'failed' && <span className={styles.failed}>{row.failure}</span>}
          </div>
        );
      })}
    </div>
  );
});
