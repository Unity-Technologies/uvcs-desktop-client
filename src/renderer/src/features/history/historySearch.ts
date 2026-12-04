import type { Label } from '@shared/domain/label';
import { userFilterTexts } from '../../lib/userName';
import type { HistoryRow } from './historyRows';

/** What the history's filter looks through: a row's changeset number, comment (or move), labels, branch and author. */
export function historyRowTexts(row: HistoryRow, labels: readonly Label[] = []): string[] {
  return row.kind === 'revision'
    ? [String(row.revision.changesetId), row.revision.comment, ...labels.map((label) => label.name), row.revision.branch, ...userFilterTexts(row.revision.owner)]
    : [String(row.change.changesetId), row.change.description, ...userFilterTexts(row.change.owner)];
}
