import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { ItemPathRow } from '../../components/ItemPathRow';
import { ItemTag } from '../../components/ItemTag';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import styles from './FilesNotUpdatedDialog.module.css';
import { notUpdatedViewOf } from './filesNotUpdated';

export type NotUpdatedChoice = 'retry' | 'incoming';

/** Lists the files an update or a switch couldn't write. Resolves to the way out the user took, or undefined. */
export function askAboutFilesNotUpdated(files: readonly FileNotUpdated[]): Promise<NotUpdatedChoice | undefined> {
  return askDialog<NotUpdatedChoice>((finish) => <FilesNotUpdatedDialog files={files} onFinish={finish} />);
}

function FilesNotUpdatedDialog({ files, onFinish }: { files: readonly FileNotUpdated[]; onFinish: (choice: NotUpdatedChoice | undefined) => void }) {
  const view = notUpdatedViewOf(files);
  const close = (): void => onFinish(undefined);

  return (
    <Dialog
      title={view.title}
      width={520}
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Close</Button>
          {view.offersIncoming && (
            <Button variant={view.primary === 'incoming' ? 'primary' : 'secondary'} onClick={() => onFinish('incoming')} autoFocus={view.primary === 'incoming'}>
              Open Incoming
            </Button>
          )}
          {view.canRetry && (
            <Button variant="primary" onClick={() => onFinish('retry')} autoFocus>
              Try again
            </Button>
          )}
        </>
      }
    >
      <p className={styles.intro}>{view.intro}</p>
      <ul className={styles.files}>
        {view.rows.map((row) => (
          <li key={row.path}>
            <ItemPathRow path={row.path} itemType="file" extras={<ItemTag tip={row.tip}>{row.tag}</ItemTag>} />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
