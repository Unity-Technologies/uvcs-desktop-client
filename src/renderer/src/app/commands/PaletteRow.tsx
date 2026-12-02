import { Command as Cmdk } from 'cmdk';
import { useRef, type MouseEvent } from 'react';
import { COPY_ENTRY_IDS } from '../../components/copyMenu';
import { PathLabel } from '../../components/PathLabel';
import { StatusBadge } from '../../components/StatusBadge';
import { runningFirst } from '../../lib/actions';
import { ROW_NAME, rowActionsShown } from '../../lib/rowMenu';
import { hotkey } from '../../lib/shortcutRegistry';
import { Highlight } from '../../ui/Highlight';
import { Kbd } from '../../ui/Kbd';
import { RowActionsButton } from '../../ui/menu/RowActionsButton';
import { RowActionsSlot, RowActionsSlotContext } from '../../ui/menu/RowActionsSlot';
import type { SearchResult } from './searchResults';
import styles from './CommandPalette.module.css';

/** Copying from a row's actions keeps the palette open, as in the branch switcher; every other action closes it first. */
const KEEP_OPEN = COPY_ENTRY_IDS;

interface PaletteRowProps {
  result: SearchResult;
  /** Under the keyboard or the pointer: the only row that offers its actions button. */
  selected: boolean;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onRun: () => void;
  /** A click with Shift: opens the result in a new window where it can (a workspace); true when it did. */
  onRunInNewWindow: (event: MouseEvent) => boolean;
  /** Runs before any of its actions that leave the palette (closes it). */
  onLeave: () => void;
  /** Takes focus back when the actions menu closes, so typing goes on where it was. */
  onMenuClosed: () => void;
}

/** One result: its icon, the highlighted label with a dimmed detail after it, a status, "current" or "hidden" pill, and its actions (Tab). */
export function PaletteRow({ result, selected, menuOpen, onMenuOpenChange, onRun, onRunInNewWindow, onLeave, onMenuClosed }: PaletteRowProps) {
  const Icon = result.icon;
  const actionsRef = useRef<HTMLButtonElement>(null);
  const showsActions = !!result.menu && (selected || menuOpen);
  const actions = showsActions && (
    <RowActionsButton
      place="beforeMarks"
      shortcut={hotkey('rowActions')}
      ref={actionsRef}
      entries={runningFirst(result.menu!(), onLeave, KEEP_OPEN)}
      open={menuOpen}
      onOpenChange={onMenuOpenChange}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        onMenuClosed();
      }}
    />
  );
  return (
    <Cmdk.Item
      value={result.id}
      className={styles.item}
      data-menu-open={menuOpen}
      {...rowActionsShown(showsActions ? 'highlighted' : null)}
      disabled={result.disabled}
      onSelect={onRun}
      // cmdk's click runs the result here, so a Shift-click that opens it in a new window is taken first (the actions
      // button keeps its clicks). It relies on two facts a cmdk or React upgrade must keep: cmdk's Item spreads its
      // props (`...etc`) before setting its own `onClick`, so this capture handler reaches the element; and React runs
      // capture handlers from the root's native capture listener before any bubble handler, so `stopPropagation`
      // here keeps cmdk's `onClick` from running.
      onClickCapture={(event) => {
        if (!actionsRef.current?.contains(event.target as Node) && onRunInNewWindow(event)) event.stopPropagation();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        if (result.menu) onMenuOpenChange(true);
      }}
    >
      <span className={styles.content}>
        <span className={styles.icon}>
          <Icon size={15} className={result.busy ? 'spinning' : undefined} />
        </span>
        <span className={styles.main} {...ROW_NAME}>
          <span className={styles.label}>
            {result.labelIsBranch ? (
              <PathLabel path={result.label} matches={result.labelMatches} fitContent />
            ) : (
              <Highlight text={result.label} positions={result.labelMatches} />
            )}
          </span>
          {result.detail && (
            <span className={styles.detail}>
              <Highlight text={result.detail} positions={result.detailMatches} />
            </span>
          )}
        </span>
        {/* Its chips, status and shortcut; the "…" lies just left of them, over the end of the name and detail. */}
        <span className={styles.marks}>
          <RowActionsSlotContext.Provider value={actions}>
            <RowActionsSlot />
          </RowActionsSlotContext.Provider>
          {result.isCurrent && <span className={styles.current}>current</span>}
          {result.isHidden && (
            <span className={styles.hidden} data-tip="Hidden branch">
              hidden
            </span>
          )}
          {result.status && <StatusBadge tone={result.status.tone} title={result.status.title} />}
          {result.shortcut && <Kbd keys={result.shortcut} />}
        </span>
      </span>
    </Cmdk.Item>
  );
}
