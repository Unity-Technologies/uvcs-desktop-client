import { useLayoutEffect, useRef } from 'react';
import { activeItemKey } from './navFit';
import type { NavSection } from './navSection';
import { PlainNavGroup } from './PlainNavGroup';
import styles from './SidebarNav.module.css';

/**
 * Groups that stay in place, then groups that scroll under them, keeping the selected item in view as the selection
 * changes (a link may open an organization far down the list). Where it's scrolled to is the window's alone, never kept.
 */
export function ScrollingNavGroups({ fixed, scrolling }: { fixed: NavSection[]; scrolling: NavSection[] }) {
  const scrollingRef = useRef<HTMLDivElement>(null);
  const activeKey = activeItemKey(scrolling);
  useLayoutEffect(() => {
    if (activeKey !== undefined) scrollingRef.current?.querySelector('[data-nav-active]')?.scrollIntoView({ block: 'nearest' });
  }, [activeKey]);

  return (
    <div className={styles.groups} data-scrolls>
      {fixed.map((section, index) => (
        <PlainNavGroup key={section.label ?? index} section={section} />
      ))}
      <div ref={scrollingRef} className={styles.scrollingGroups}>
        {scrolling.map((section, index) => (
          <PlainNavGroup key={section.label ?? index} section={section} />
        ))}
      </div>
    </div>
  );
}
