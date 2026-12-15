import type { ReactNode } from 'react';

/** One of a sidebar's groups: its title and its items, each an element that renders a `NavItem`. */
export interface NavSection {
  label?: string;
  items: NavSectionItem[];
}

export interface NavSectionItem {
  key: string;
  element: ReactNode;
  /** Its item is the one selected: More looks selected while it lists it. */
  active?: boolean;
}
