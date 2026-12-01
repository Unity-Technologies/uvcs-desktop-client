import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { EVERYONE, isEveryone, MINE, rememberedPick, type PeoplePick } from './peopleFilter';
import { rememberedDateRange } from './dateRange';
import { sincePresetOf } from './sincePresets';

/**
 * How a view reads what an older version of it remembered under another name, e.g. a chip that became a menu: today's
 * filters for the old values found, checked as any remembered value is (`restoredFilters`).
 */
export type FilterUpgrade<Filters> = (remembered: Record<string, unknown>) => Partial<Filters>;

/** What every view's filter bar holds: the text typed and whose rows show; each view adds its time range and kinds. */
export interface ViewFilters {
  text: string;
  people: PeoplePick;
}

export interface ViewFilterActions<Filters> {
  update: (changes: Partial<Filters>) => void;
  /** "Clear filters": no text, everyone, and the view's kinds back to showing all. The time range stays. */
  clear: () => void;
}

/**
 * One store per view for its filters, remembered the same way everywhere: the time range, the kinds, the view
 * options and whether it shows only the user's rows are kept across sessions; the text typed and the people picked by
 * name (the repository's) are kept for the session. `cleared` holds what "Clear filters" resets besides the text and
 * the people: the kinds and statuses that narrow the list. `forSession` names the view's own filters that hold the
 * repository's objects (a branch picked by name), kept for the session as the people picked by name are. `upgrade`
 * reads the view's renamed filters (`FilterUpgrade`).
 */
export function createViewFilters<Filters extends ViewFilters>(
  name: string,
  defaults: Filters,
  cleared: Partial<Filters> = {},
  forSession: readonly (keyof Filters)[] = [],
  upgrade?: FilterUpgrade<Filters>,
) {
  return create<Filters & ViewFilterActions<Filters>>()(
    persist(
      (set) =>
        ({
          ...defaults,
          update: (changes: Partial<Filters>) => set(changes as Partial<Filters & ViewFilterActions<Filters>>),
          clear: () => set(clearedFilters(cleared) as Partial<Filters & ViewFilterActions<Filters>>),
        }) as Filters & ViewFilterActions<Filters>,
      {
        name,
        // 2: Code reviews' "I'm a reviewer" chip became a menu (`reviewerIsMe` to `reviewer`). 3: their State chip ticks
        // states (`mergeRequestState` to `mergeRequestStates`). A new version has every view's remembered filters read
        // once more by `restoredFilters`, which keeps today's as they are.
        version: 3,
        partialize: (state) => rememberedFilters(state, forSession),
        migrate: (persisted) => restoredFilters(persisted, defaults, upgrade) as Filters & ViewFilterActions<Filters>,
      },
    ),
  );
}

/** What "Clear filters" sets. */
export function clearedFilters<Filters extends ViewFilters>(cleared: Partial<Filters>): Partial<Filters> {
  return { ...cleared, text: '', people: EVERYONE };
}

/** Whether "Clear filters" would show more: text typed, people picked, or a kind narrowing the list. */
export function isFiltering<Filters extends ViewFilters>(filters: Filters, cleared: Partial<Filters> = {}): boolean {
  if (filters.text.trim() !== '' || !isEveryone(filters.people)) return true;
  return (Object.keys(cleared) as (keyof Filters)[]).some((key) => !sameFilterValue(filters[key], cleared[key]));
}

/** Whether a filter holds its cleared value: a list (the states ticked) by its items, in order; anything else as it is. */
export function sameFilterValue(value: unknown, cleared: unknown): boolean {
  if (Array.isArray(value) && Array.isArray(cleared)) return value.length === cleared.length && value.every((item, index) => item === cleared[index]);
  return value === cleared;
}

/** What is kept across sessions: everything but the text, the actions, the people picked by name and `forSession`. */
export function rememberedFilters<Filters extends ViewFilters>(state: Filters, forSession: readonly (keyof Filters)[] = []): Partial<Filters> {
  const forgotten = new Set<PropertyKey>(['text', ...forSession]);
  const kept = Object.fromEntries(Object.entries(state).filter(([key, value]) => !forgotten.has(key) && typeof value !== 'function')) as Partial<Filters>;
  return { ...kept, people: rememberedPick(state.people) };
}

/**
 * Filters remembered before this store, or by an older one, as today's: `onlyMine` becomes the people's Mine, the
 * Branch Explorer's own date ranges become the shared presets, a filter the view renamed reads as its `upgrade` says
 * (`FilterUpgrade`), and what the view no longer has is dropped.
 */
export function restoredFilters<Filters extends ViewFilters>(persisted: unknown, defaults: Filters, upgrade?: FilterUpgrade<Filters>): Partial<Filters> {
  if (typeof persisted !== 'object' || persisted === null) return {};
  const remembered = persisted as Record<string, unknown>;
  const old: Record<string, unknown> = { ...remembered, ...upgrade?.(remembered) };
  const restored: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(old)) {
    if (!(key in defaults) || key === 'text') continue;
    const fallback = (defaults as Record<string, unknown>)[key];
    const since = typeof fallback === 'string' ? sincePresetOf(fallback) : undefined;
    if (since !== undefined) restored[key] = rememberedDateRange(value) ?? fallback;
    else if (typeof value === typeof fallback) restored[key] = value;
  }
  if (typeof old.onlyMine === 'boolean') restored.people = old.onlyMine ? MINE : EVERYONE;
  if (restored.people !== undefined) restored.people = rememberedPick(restored.people as PeoplePick);
  return restored as Partial<Filters>;
}
