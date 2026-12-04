import type { DeletedItemsApi } from '@shared/api/deletedItems';
import { cmPlace } from '../cm/cmPlace';
import { deletedItemOf, deletedItemPathReader, deletedItemsArgs, FOUND_DELETED_ITEMS } from '../cm/deletedItems';
import { layoutReader } from '../cm/formatRecords';
import { resolvedRootOf } from '../cm/printedWorkspacePaths';
import type { ServiceContext } from './ServiceContext';

/**
 * `cm find removed` takes seconds on a large repository (5 s for a month of a busy one, 17 s for a year), so it runs
 * in a process of its own: a pooled shell held that long would stall every read behind it.
 */
export function createDeletedItemsService({ cm }: ServiceContext): DeletedItemsApi {
  return {
    async list(place, filter) {
      const at = cmPlace(place);
      const workspacePath = place.kind === 'workspace' ? place.workspacePath : undefined;
      const pathOf = deletedItemPathReader(workspacePath, process.platform, workspacePath && (await resolvedRootOf(workspacePath)));
      const found = await cm.executeRecords(deletedItemsArgs(filter, at.repository), layoutReader(FOUND_DELETED_ITEMS), at.options);
      return found.map((deletion) => deletedItemOf(deletion, pathOf));
    },
  };
}
