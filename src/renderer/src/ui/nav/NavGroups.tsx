import { navFit } from './navFit';
import type { NavSection } from './navSection';
import { OverflowingNavGroups } from './OverflowingNavGroups';
import { useInRail } from './railContext';
import { ScrollingNavGroups } from './ScrollingNavGroups';

interface NavGroupsProps {
  sections: NavSection[];
  /**
   * The first group that scrolls while the sidebar is expanded, those before it staying in place: for groups that grow
   * with the user's data (the home sidebar's servers). Left out, nothing scrolls.
   */
  scrollsFrom?: number;
}

/**
 * The sidebar's groups, fitted to its height (`navFit`): from `scrollsFrom` on they scroll while it's expanded;
 * otherwise, and always on the rail, as many items show as fit and a More item lists the rest (`OverflowingNavGroups`).
 */
export function NavGroups({ sections, scrollsFrom }: NavGroupsProps) {
  const fit = navFit({ rail: useInRail(), scrollsFrom, sectionCount: sections.length });
  if (fit.kind === 'more') return <OverflowingNavGroups sections={sections} />;
  return <ScrollingNavGroups fixed={sections.slice(0, fit.fixed)} scrolling={sections.slice(fit.fixed)} />;
}
