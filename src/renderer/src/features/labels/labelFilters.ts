import type { Label } from '@shared/domain/label';
import type { QueryFilter } from '@shared/domain/query';
import { pickedOwners, type PeoplePick } from '../../lib/peopleFilter';
import { dateBoundsOf, type DateRange } from '../../lib/dateRange';
import { userFilterTexts } from '../../lib/userName';

/** What Labels asks `cm find label` for: the time range and the people picked (once picking paused); the text is matched locally. */
export function labelsQuery({ since, people }: { since: DateRange; people: PeoplePick }, today = new Date()): QueryFilter {
  return { ...dateBoundsOf(since, today), owners: pickedOwners(people) };
}

/** What a label's row shows, which its filter looks through: the name, comment, branch and creator. */
export function labelFilterTexts(label: Pick<Label, 'name' | 'comment' | 'branch' | 'owner'>): string[] {
  return [label.name, label.comment, label.branch, ...userFilterTexts(label.owner)];
}

/** What a label picker's search looks through: the name it shows. */
export function labelChoiceTexts(label: Pick<Label, 'name'>): readonly string[] {
  return [label.name];
}

/** The labels a label picker offers of those its search left (`matching`): all but `exclude`, the one being compared. */
export function labelChoices(matching: readonly Label[], exclude: string | undefined): Label[] {
  return matching.filter((label) => label.name !== exclude);
}
