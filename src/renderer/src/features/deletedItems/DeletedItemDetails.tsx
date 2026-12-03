import { ArchiveRestore, Trash2 } from 'lucide-react';
import type { DeletedItem } from '@shared/domain/deletedItem';
import { workspacePathOf, type Place } from '@shared/domain/place';
import { DetailsHeading } from '../../components/DetailsHeading';
import type { MenuEntry } from '../../lib/actions';
import { formatDateTime } from '../../lib/formatDate';
import { Button } from '../../ui/Button';
import { DetailsPanel } from '../../ui/DetailsPanel';
import { DetailsSection } from '../../ui/DetailsSection';
import { PropertyList } from '../../ui/PropertyList';
import { restoreDeletedItems } from '../diff/restoreDeleted';
import { deletedItemRestores, restoreLabel } from './deletedItemRestores';

/** The deletion, with a Restore button where the place has a workspace to restore it into. */
export function DeletedItemDetails({ place, item, meta, menu }: { place: Place; item: DeletedItem; meta: DeletedItem | undefined; menu: MenuEntry[] }) {
  const workspacePath = workspacePathOf(place);
  const restores = deletedItemRestores([item], () => meta);
  const nameStart = item.path.lastIndexOf('/') + 1;
  const serverPath = `/${item.path}`;

  return (
    <DetailsPanel
      icon={<Trash2 />}
      kind="Deleted item"
      context={`/${item.path.slice(0, nameStart)}`}
      heading={<DetailsHeading name={item.path.slice(nameStart)} />}
      author={{ user: item.owner, date: item.date }}
      primaryAction={
        workspacePath !== null && (
          <Button variant="primary" size="small" icon={<ArchiveRestore size={13} />} onClick={() => void restoreDeletedItems(workspacePath, restores)}>
            {restoreLabel([item], restores)}
          </Button>
        )
      }
      menu={menu}
      primaryActionId="restore"
    >
      <DetailsSection title="Details">
        <PropertyList
          properties={[
            { label: 'Path', value: serverPath, mono: true, copyText: serverPath },
            { label: 'Deleted', value: formatDateTime(item.date) },
            { label: 'Changeset', value: String(item.changesetId) },
            { label: 'Branch', value: item.branch },
            { label: 'Repository', value: item.repository },
          ]}
        />
      </DetailsSection>
    </DetailsPanel>
  );
}
