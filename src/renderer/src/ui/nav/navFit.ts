/**
 * How a sidebar's groups fit its height (`NavGroups`): `more` shows the items that fit and a More item listing the
 * rest (`shownItemCount`); `scroll` keeps the first `fixed` groups in place and scrolls the others.
 */
export type NavFit = { kind: 'more' } | { kind: 'scroll'; fixed: number };

interface NavFitInput {
  /** Folded into the rail, which shows no scrollbar. */
  rail: boolean;
  /** The first group that scrolls, in a sidebar whose groups grow with the user's data (the home one's servers); none in one that never scrolls. */
  scrollsFrom: number | undefined;
  sectionCount: number;
}

/**
 * The expanded home sidebar scrolls its servers, as some people have dozens of organizations and a list reached only
 * through More read as cut off: the wheel did nothing. The rail, and the workspace sidebar's few fixed views, keep More.
 */
export function navFit({ rail, scrollsFrom, sectionCount }: NavFitInput): NavFit {
  if (rail || scrollsFrom === undefined || scrollsFrom >= sectionCount) return { kind: 'more' };
  return { kind: 'scroll', fixed: Math.max(0, scrollsFrom) };
}

/** The key of the selected item among the groups, which a scrolling sidebar keeps in view. */
export function activeItemKey(sections: readonly { items: readonly { key: string; active?: boolean }[] }[]): string | undefined {
  for (const section of sections) {
    const active = section.items.find((item) => item.active);
    if (active) return active.key;
  }
  return undefined;
}
