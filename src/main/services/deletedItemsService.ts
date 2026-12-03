import type { DeletedItemsApi } from '@shared/api/deletedItems';
import { cmPlace } from '../cm/cmPlace';
import { deletedItemOf, deletedItemPathReader, deletedItemsArgs, FOUND_DELETED_ITEMS } from '../cm/deletedItems';
import { layoutReader } from '../cm/formatRecords';
import { resolvedRootOf } from '../cm/printedWorkspacePaths';
import type { ServiceContext } from './ServiceContext';

export function createDeletedItemsService({ cm }: ServiceContext): DeletedItemsApi {
  return {
    async list(place, filter) {
      const at = cmPlace(place);
      const workspacePath = place.kind === 'workspace' ? place.workspacePath : undefined;
      const pathOf = deletedItemPathReader(workspacePath, process.platform, workspacePath && (await resolvedRootOf(workspacePath)));
      const found = await cm.queryRecords(deletedItemsArgs(filter, at.repository), layoutReader(FOUND_DELETED_ITEMS), at.options);
      return found.map((deletion) => deletedItemOf(deletion, pathOf));
    },
  };
}
