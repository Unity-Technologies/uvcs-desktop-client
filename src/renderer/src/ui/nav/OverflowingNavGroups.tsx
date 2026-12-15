import * as Popover from '@radix-ui/react-popover';
import { MoreHorizontal } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { NavSection } from './navSection';
import { shownItemCount, type NavLayout } from './navOverflow';
import { PlainNavGroup } from './PlainNavGroup';
import { RailContext, useInRail } from './railContext';
import { NavItem } from './SidebarNav';
import styles from './SidebarNav.module.css';

/**
 * The sidebar's groups, as many of their items as fit and a More item after them listing the rest in a popover
 * (`shownItemCount`): no scrollbar, which the rail couldn't show, and nothing out of sight. It measures its items as
 * they are (a tile's label may take two lines) whenever its size changes; the items it moves into More stay laid out,
 * out of sight, so they're measured too.
 */
export function OverflowingNavGroups({ sections }: { sections: NavSection[] }) {
  const rail = useInRail();
  const containerRef = useRef<HTMLDivElement>(null);
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  const [shown, setShown] = useState(total);
  // Measured again when the items or the rail change, not on every render: the parents rebuild `sections` each time.
  const itemKeys = sections.flatMap((section) => section.items.map((item) => item.key)).join('\n');

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = (): void => setShown(shownItemCount(measuredLayout(container), container.clientHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [itemKeys, rail]);

  const hidden = hiddenSections(sections, shown);
  const moreSection = moreSectionIndex(sections, shown);
  let before = 0;

  return (
    <div ref={containerRef} className={styles.groups}>
      {sections.map((section, index) => {
        const first = before;
        before += section.items.length;
        const showsItems = first < shown;
        return (
          <div key={section.label ?? index} className={styles.group} data-nav-group data-hidden={!showsItems && index !== moreSection}>
            {section.label && (
              <div className={styles.groupLabel} data-nav-label data-hidden={!showsItems}>
                {section.label}
              </div>
            )}
            {section.items.map((item, position) => (
              <div key={item.key} className={styles.slot} data-nav-slot data-hidden={first + position >= shown} inert={first + position >= shown}>
                {item.element}
              </div>
            ))}
            {index === moreSection && <MoreItem sections={hidden} needed={shown < total} />}
          </div>
        );
      })}
    </div>
  );
}

/** The More item and its popover, listing the items that don't fit under their groups' titles; laid out even unneeded, to be measured. */
function MoreItem({ sections, needed }: { sections: NavSection[]; needed: boolean }) {
  const [open, setOpen] = useState(false);
  const active = sections.some((section) => section.items.some((item) => item.active));
  // Choosing one of its items closes it.
  const closeOnItem = (event: MouseEvent): void => {
    if (event.target instanceof Element && event.target.closest('button')) setOpen(false);
  };

  return (
    <div className={styles.slot} data-nav-more data-hidden={!needed} inert={!needed}>
      <Popover.Root open={open && needed} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <NavItem icon={<MoreHorizontal size={15} />} label="More" active={active} />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className={styles.morePopover} side="right" align="end" sideOffset={6} collisionPadding={8} onClick={closeOnItem}>
            <RailContext.Provider value={false}>
              {sections.map((section, index) => (
                <PlainNavGroup key={section.label ?? index} section={section} />
              ))}
            </RailContext.Provider>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** The group More goes in: the one of the last item that shows (the first when none does). */
function moreSectionIndex(sections: NavSection[], shown: number): number {
  let before = 0;
  for (const [index, section] of sections.entries()) {
    before += section.items.length;
    if (before >= shown) return index;
  }
  return sections.length - 1;
}

/** The items past the first `shown`, under their groups' titles. */
function hiddenSections(sections: NavSection[], shown: number): NavSection[] {
  let before = 0;
  return sections.flatMap((section) => {
    const first = before;
    before += section.items.length;
    const items = section.items.filter((_, position) => first + position >= shown);
    return items.length > 0 ? [{ ...section, items }] : [];
  });
}

/** The heights `shownItemCount` needs, read from the laid-out groups (every item laid out, shown or not). */
function measuredLayout(container: HTMLElement): NavLayout {
  const groups = [...container.querySelectorAll<HTMLElement>('[data-nav-group]')];
  const gapOf = (element: Element | undefined): number => (element ? parseFloat(getComputedStyle(element).rowGap) || 0 : 0);
  return {
    groups: groups.map((group) => ({
      labelHeight: group.querySelector<HTMLElement>('[data-nav-label]')?.offsetHeight ?? 0,
      itemHeights: [...group.querySelectorAll<HTMLElement>('[data-nav-slot]')].map((slot) => slot.offsetHeight),
    })),
    groupGap: gapOf(container),
    itemGap: gapOf(groups[0]),
    moreHeight: container.querySelector<HTMLElement>('[data-nav-more]')?.offsetHeight ?? 0,
  };
}
