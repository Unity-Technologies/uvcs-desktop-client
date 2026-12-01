import type { Place } from '@shared/domain/place';
import { everyBranchQuery } from '../../commands/paletteQueries';
import { NOWHERE } from '../../commands/usePaletteLists';

/**
 * The branches Settings suggests from: a branch naming rule (`useBranchNaming`) or the tracker the branch comments link
 * to (`useSuggestedLink`). Every branch, read as the palette reads it (`everyBranchQuery`), so a list the palette or a
 * comment's suggestions read recently answers it with no command, and one read here answers them. Read only while
 * there's something to suggest (`wanted`) and a place is open.
 */
export function suggestionBranchesQuery(place: Place | null, wanted: boolean) {
  return { ...everyBranchQuery(place ?? NOWHERE), enabled: wanted && place !== null };
}
