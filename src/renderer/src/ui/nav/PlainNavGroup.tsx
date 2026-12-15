import type { NavSection } from './navSection';
import styles from './SidebarNav.module.css';

/** A group with every item shown: its title, then its items. */
export function PlainNavGroup({ section }: { section: NavSection }) {
  return (
    <div className={styles.group}>
      {section.label && <div className={styles.groupLabel}>{section.label}</div>}
      {section.items.map((item) => (
        <div key={item.key} data-nav-active={item.active || undefined}>
          {item.element}
        </div>
      ))}
    </div>
  );
}
