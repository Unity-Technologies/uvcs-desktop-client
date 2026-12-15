import { createContext, useContext } from 'react';

/** Whether the sidebar around shows as its rail (`Sidebar`); a popover off the rail lists its items expanded. */
export const RailContext = createContext(false);

/** Whether the sidebar around shows as its rail: each item a tile, its icon over its label in small type. */
export function useInRail(): boolean {
  return useContext(RailContext);
}
