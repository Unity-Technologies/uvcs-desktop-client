import type { ReactNode, Ref } from 'react';
import { Highlight } from '../Highlight';
import { navBadgeText, type NavBadge } from './navBadgeText';
import { navItemTip } from './navItemTip';
import { RailContext, useInRail } from './railContext';
import styles from './SidebarNav.module.css';

interface SidebarProps {
  children: ReactNode;
  width?: number;
  /** Folded into a narrow rail of tiles. */
  rail?: boolean;
}

/** The column that holds an app sidebar, under the window's top bar. The rail's width is its CSS's. */
export function Sidebar({ children, width = 216, rail = false }: SidebarProps) {
  return (
    <nav className={styles.sidebar} data-rail={rail} style={{ width: rail ? undefined : width }}>
      <RailContext.Provider value={rail}>{children}</RailContext.Provider>
    </nav>
  );
}

interface NavItemProps {
  icon: ReactNode;
  /** Its name, shown and read as it; the tooltip and screen readers keep it whole when the rail shortens it. */
  label: string;
  /** Shown instead of the label on the rail's tile, where room is short ("Expand" for "Expand sidebar"). */
  railLabel?: string;
  /** Quiet text at the right, e.g. "Cloud". */
  detail?: string;
  /** A count at the right, e.g. pending changes. */
  badge?: NavBadge;
  /**
   * A dot at the right, saying what waits there ("Changes left on /main/task · restore them in Changes"): the words
   * show under the item's tooltip and are read with it.
   */
  dot?: string;
  active?: boolean;
  /** Active, but a page is open on top of it. */
  dimmed?: boolean;
  /** Shown with its label as a tooltip. */
  shortcut?: string;
  onClick?: () => void;
  /** What a popover's trigger adds to it (More): its ref, state and ARIA attributes. */
  ref?: Ref<HTMLButtonElement>;
}

export function NavItem(props: NavItemProps) {
  const { icon, label, railLabel, detail, badge, dot, active = false, dimmed = false, shortcut, onClick, ...trigger } = props;
  const rail = useInRail();
  const tip = navItemTip({ label, railLabel, detail, badge, dot, shortcut }, rail);
  const shownLabel = rail && railLabel ? railLabel : label;

  return (
    <button
      type="button"
      className={styles.item}
      data-active={active}
      data-dimmed={dimmed}
      // Dimmed, a page shows over it: the page, or the entry leading to it, is the current one.
      aria-current={active && !dimmed ? 'page' : undefined}
      data-tip={tip}
      data-tip-sub={dot}
      data-tip-shortcut={shortcut}
      aria-label={shownLabel === label ? undefined : label}
      aria-description={dot}
      onClick={onClick}
      {...trigger}
    >
      <span className={styles.icon}>{icon}</span>
      {/* Marked where a surrounding `HighlightQuery` filters the sidebar (the home sidebar's organization filter). */}
      <span className={styles.label}>
        <Highlight text={shownLabel} />
      </span>
      {detail && <span className={styles.detail}>{detail}</span>}
      {dot && <span className={styles.dot} />}
      {badge?.count ? <span className={styles.badge}>{navBadgeText(badge, rail)}</span> : null}
    </button>
  );
}

/** Pushes what follows to the bottom of the sidebar. */
export function NavFooter({ children }: { children: ReactNode }) {
  return <div className={styles.footer}>{children}</div>;
}

export { useInRail } from './railContext';
export type { NavSection, NavSectionItem } from './navSection';
