import type { Label } from '@shared/domain/label';
import type { TextsOf } from '../../lib/listFilter/filterTexts';
import type { HistoryRow } from './historyRows';
import { historyRowTexts } from './historySearch';

/** What the history's search looks through, a revision found by its changeset's labels too (`historyRowTexts`). */
export function historyTextsOf(labelsByChangeset: ReadonlyMap<number, readonly Label[]>): TextsOf<HistoryRow> {
  return (row) => historyRowTexts(row, row.kind === 'revision' ? labelsByChangeset.get(row.revision.changesetId) : undefined);
}
