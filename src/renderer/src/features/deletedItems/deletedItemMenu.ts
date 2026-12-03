import type { DeletedItem } from '@shared/domain/deletedItem';
import { workspacePathOf, type Place } from '@shared/domain/place';
import type { MenuEntry } from '../../lib/actions';
import { copySubmenu } from '../../components/copyMenu';
import { menuAction } from '../../components/menuWords';
import { groupedMenu } from '../../lib/menuGroups';
import { openChangesetDiff } from '../changesets/changesetOperations';
import { restoreDeletedItems, restoreDeletedItemTo } from '../diff/restoreDeleted';
import { deletedItemRestores, restoreLabel } from './deletedItemRestores';

/**
 * A deletion's menu: restoring it into the workspace, where it was or, for one item alone, anywhere ("Restore to…"),
 * the changeset that deleted it, and copying. A repository explored without a workspace has nowhere to restore to.
 */
export function deletedItemMenu(place: Place, selected: DeletedItem[], metaOf: (item: DeletedItem) => DeletedItem | undefined): MenuEntry[] {
  const workspacePath = workspacePathOf(place);
  const restores = deletedItemRestores(selected, metaOf);
  const single = selected.length === 1 ? selected[0]! : null;
  return groupedMenu([
    workspacePath !== null && restores.length > 0 && menuAction('restore', () => void restoreDeletedItems(workspacePath, restores), { label: restoreLabel(selected, restores) }),
    workspacePath !== null && restores.length === 1 && menuAction('restoreTo', () => void restoreDeletedItemTo(workspacePath, restores[0]!)),
    single && menuAction('changesetDiff', () => openChangesetDiff({ id: single.changesetId }, single.path), { label: `Open diff of changeset ${single.changesetId}` }),
    copySubmenu('', { serverPath: selected.map((item) => `/${item.path}`).join('\n') }, { count: selected.length }),
  ]);
}
