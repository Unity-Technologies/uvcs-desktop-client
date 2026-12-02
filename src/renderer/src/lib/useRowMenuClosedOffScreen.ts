import { useEffect } from 'react';

/**
 * Forgets which row's menu is open once that row is no longer rendered (scrolled out of a virtual list while its menu
 * was open, which unmounts its "…" without closing it): otherwise the row would open its menu again by itself as it
 * scrolls back, and keep the selection's "…" from showing meanwhile.
 */
export function useRowMenuClosedOffScreen(menuFor: string | null, renderedKeys: readonly string[], close: () => void): void {
  const gone = menuFor !== null && !renderedKeys.includes(menuFor);
  useEffect(() => {
    if (gone) close();
  }, [gone]);
}
