import { useState } from 'react';
import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { ItemPathRow } from '../../components/ItemPathRow';
import { ItemTag } from '../../components/ItemTag';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import styles from './FilesNotUpdatedDialog.module.css';
import { checkedFilesOf, notUpdatedViewOf } from './filesNotUpdated';

/** Trying the checked files again, discarding the changes made here to the checked files, or Incoming. */
export type NotUpdatedChoice = { action: 'retry' | 'discard'; files: FileNotUpdated[] } | { action: 'incoming' };

/** Lists the files an update or a switch couldn't write. Resolves to the way out the user took, or undefined. */
export function askAboutFilesNotUpdated(files: readonly FileNotUpdated[]): Promise<NotUpdatedChoice | undefined> {
  return askDialog<NotUpdatedChoice>((finish) => <FilesNotUpdatedDialog files={files} onFinish={finish} />);
}

function FilesNotUpdatedDialog({ files, onFinish }: { files: readonly FileNotUpdated[]; onFinish: (choice: NotUpdatedChoice | undefined) => void }) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set(files.map((file) => file.path)));
  const view = notUpdatedViewOf(files, checked);
  const close = (): void => onFinish(undefined);
  const finishWithChecked = (action: 'retry' | 'discard'): void => onFinish({ action, files: checkedFilesOf(files, checked) });
  const checkAll = (on: boolean): void => setChecked(new Set(on ? files.map((file) => file.path) : []));
  const check = (path: string, on: boolean): void =>
    setChecked((current) => {
      const next = new Set(current);
      if (on) next.add(path);
      else next.delete(path);
      return next;
    });

  return (
    <Dialog
      title={view.title}
      width={600}
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Close</Button>
          {view.offersIncoming && (
            <Button variant={view.primary === 'incoming' ? 'primary' : 'secondary'} onClick={() => onFinish({ action: 'incoming' })} autoFocus={view.primary === 'incoming'}>
              Open Incoming
            </Button>
          )}
          {view.discard !== 'hidden' && (
            <Button disabled={view.discard === 'disabled'} onClick={() => finishWithChecked('discard')}>
              Discard my changes and update
            </Button>
          )}
          {view.retry !== 'hidden' && (
            <Button variant="primary" disabled={view.retry === 'disabled'} onClick={() => finishWithChecked('retry')} autoFocus>
              Try again
            </Button>
          )}
        </>
      }
    >
      <p className={styles.intro}>{view.intro}</p>
      <div className={styles.selectAll}>
        <Checkbox checked={view.allChecked} onChange={checkAll} label="Select all" />
      </div>
      <ul className={styles.files}>
        {view.rows.map((row) => (
          <li key={row.path}>
            <Checkbox checked={row.checked} onChange={(on) => check(row.path, on)} ariaLabel={row.path} />
            <div className={styles.row}>
              <ItemPathRow path={row.path} itemType="file" extras={<ItemTag tip={row.tip}>{row.tag}</ItemTag>} />
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
