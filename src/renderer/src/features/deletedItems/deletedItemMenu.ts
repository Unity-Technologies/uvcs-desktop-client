import type { DeletedItem } from '@shared/domain/deletedItem';
import type { MenuEntry } from '../../lib/actions';
import { copySubmenu } from '../../components/copyMenu';
import { menuAction } from '../../components/menuWords';
import { groupedMenu } from '../../lib/menuGroups';
import { restoreDeletedItems, restoreDeletedItemTo } from '../diff/restoreDeleted';
import { deletedItemRestores, restoreLabel } from './deletedItemRestores';

/**
 * A deletion's menu: restoring it into the workspace, where it was or, for one item alone, anywhere ("Restore to…"),
 * and copying its path. `beforeRestore` runs first: the dialog listing it closes.
 */
export function deletedItemMenu(
  workspacePath: string,
  selected: DeletedItem[],
  metaOf: (item: DeletedItem) => DeletedItem | undefined,
  beforeRestore: () => void = () => {},
): MenuEntry[] {
  const restores = deletedItemRestores(selected, metaOf);
  return groupedMenu([
    restores.length > 0 &&
      menuAction('restore', () => {
        beforeRestore();
        void restoreDeletedItems(workspacePath, restores);
      }, { label: restoreLabel(selected, restores) }),
    restores.length === 1 &&
      menuAction('restoreTo', () => {
        beforeRestore();
        void restoreDeletedItemTo(workspacePath, restores[0]!);
      }),
    copySubmenu('', { serverPath: selected.map((item) => `/${item.path}`).join('\n') }, { count: selected.length }),
  ]);
}
