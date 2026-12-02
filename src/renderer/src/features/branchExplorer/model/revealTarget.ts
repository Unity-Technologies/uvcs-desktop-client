import { branchLabel } from '../../../lib/branchLabels';
import { isPickedDays, type DateRange, type PickedDays } from '../../../lib/dateRange';
import { longerPresets, sinceDateFor } from '../../../lib/sincePresets';
import type { GraphLayout } from './layoutGraph';

/**
 * Something to show in the Branch Explorer from another view. `date` (when the object was made)
 * lets a reveal widen the date range just enough instead of loading all history.
 */
export type RevealTarget =
  | { kind: 'changeset'; id: number; date?: string }
  | { kind: 'branch'; name: string; date?: string }
  | { kind: 'label'; name: string; changeset: number; date?: string };

/** What a target is in the graph, once found there. */
export type RevealHit = { kind: 'changeset'; id: number } | { kind: 'branch'; name: string } | { kind: 'label'; name: string; changeset: number };

export function resolveReveal(target: RevealTarget, layout: GraphLayout): RevealHit | null {
  switch (target.kind) {
    case 'changeset':
      return layout.nodes.has(target.id) ? { kind: 'changeset', id: target.id } : null;
    case 'branch':
      return layout.lanesByBranch.has(target.name) ? { kind: 'branch', name: target.name } : null;
    case 'label':
      return layout.labelsByChangeset.get(target.changeset)?.some((label) => label.name === target.name) ? { kind: 'label', name: target.name, changeset: target.changeset } : null;
  }
}

/** What currently limits the graph, as far as a reveal is concerned. */
export interface RevealLimits {
  /** A focus, "only related to mine", "hide merged", unchecked branches or an author. */
  filtersActive: boolean;
  dateRange: DateRange;
  showHiddenBranches: boolean;
}

/** One step towards showing a target the graph hides, from the least to the most disruptive. */
export type RevealRelaxation = { kind: 'clearFilters' } | { kind: 'widenDates'; dateRange: DateRange } | { kind: 'showHidden' };

/** The next thing to relax while a target is not in the graph; null once nothing is left to relax. */
export function nextRelaxation(limits: RevealLimits, targetDate: string | undefined, now = new Date()): RevealRelaxation | null {
  if (limits.filtersActive) return { kind: 'clearFilters' };
  if (limits.dateRange !== 'anyTime') return { kind: 'widenDates', dateRange: rangeIncluding(targetDate, limits.dateRange, now) };
  if (!limits.showHiddenBranches) return { kind: 'showHidden' };
  return null;
}

/** What a reveal does once the graph settled: show what it found, relax one limit and look again, or give up. */
export type RevealStep = { kind: 'reveal'; hit: RevealHit } | RevealRelaxation | { kind: 'notInGraph' };

export function revealStep(target: RevealTarget, layout: GraphLayout, limits: RevealLimits, now = new Date()): RevealStep {
  const hit = resolveReveal(target, layout);
  if (hit) return { kind: 'reveal', hit };
  return nextRelaxation(limits, target.date, now) ?? { kind: 'notInGraph' };
}

/** "Changeset 12", "Branch /main/task", "Label v1.0". */
export function describeRevealTarget(target: RevealTarget): string {
  switch (target.kind) {
    case 'changeset':
      return `Changeset ${target.id}`;
    case 'branch':
      return `Branch ${branchLabel(target.name)}`;
    case 'label':
      return `Label ${target.name}`;
  }
}

/** The smallest widening of `current` that reaches `date`; all history when the date is unknown. */
function rangeIncluding(date: string | undefined, current: DateRange, now: Date): DateRange {
  if (!date) return 'anyTime';
  const day = date.slice(0, 10);
  if (isPickedDays(current)) return pickedDaysIncluding(day, current);
  return longerPresets(current).find((preset) => (sinceDateFor(preset, now) ?? '') <= day) ?? 'anyTime';
}

/** The picked days stretched to `day`, so the range stays the user's; all history when `day` is in them already. */
function pickedDaysIncluding(day: string, current: PickedDays): DateRange {
  const from = day < current.from ? day : current.from;
  const to = current.to && day > current.to ? day : current.to;
  if (from === current.from && to === current.to) return 'anyTime';
  return to ? { from, to } : { from };
}
