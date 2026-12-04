import { useRef, useState, type KeyboardEvent } from 'react';
import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { ItemPathRow } from '../../components/ItemPathRow';
import { ItemTag } from '../../components/ItemTag';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import styles from './FilesNotUpdatedDialog.module.css';
import { checkedFilesOf, notUpdatedViewOf, pathAfter } from './filesNotUpdated';

/** Trying the checked files again, discarding the changes made here to the checked files, or Incoming. */
export type NotUpdatedChoice = { action: 'retry' | 'discard'; files: FileNotUpdated[] } | { action: 'incoming' };

/** Lists the files an update or a switch couldn't write. Resolves to the way out the user took, or undefined. */
export function askAboutFilesNotUpdated(files: readonly FileNotUpdated[]): Promise<NotUpdatedChoice | undefined> {
  return askDialog<NotUpdatedChoice>((finish) => <FilesNotUpdatedDialog files={files} onFinish={finish} />);
}

function FilesNotUpdatedDialog({ files, onFinish }: { files: readonly FileNotUpdated[]; onFinish: (choice: NotUpdatedChoice | undefined) => void }) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set(files.map((file) => file.path)));
  const [selected, setSelected] = useState<string | undefined>(files[0]?.path);
  const list = useRef<HTMLUListElement>(null);
  const view = notUpdatedViewOf(files, checked, selected);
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

  const select = (path: string): void => {
    setSelected(path);
    list.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)?.focus();
  };
  const moveSelection = (event: KeyboardEvent): void => {
    if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || !view.detail) return;
    event.preventDefault();
    select(pathAfter(files, view.detail.path, event.key === 'ArrowDown' ? 1 : -1));
  };

  return (
    <Dialog
      title={view.title}
      width={640}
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
      <div className={styles.box}>
        <div className={styles.header}>
          <Checkbox checked={view.allChecked} onChange={checkAll} label="Select all" />
        </div>
        <ul ref={list} className={styles.files} aria-label="Files not updated" onKeyDown={moveSelection}>
          {view.rows.map((row) => (
            <li key={row.path} className={row.selected ? styles.selected : undefined}>
              <Checkbox checked={row.checked} onChange={(on) => check(row.path, on)} ariaLabel={row.path} />
              <button
                type="button"
                className={styles.row}
                data-path={row.path}
                aria-current={row.selected}
                tabIndex={row.selected ? 0 : -1}
                onClick={() => setSelected(row.path)}
              >
                <ItemPathRow path={row.path} itemType="file" extras={<ItemTag tip={row.tip}>{row.tag}</ItemTag>} />
              </button>
            </li>
          ))}
        </ul>
        {view.detail && (
          <section className={`${styles.detail} selectable`} aria-label="Selected file">
            <p className={styles.detailPath}>{view.detail.path}</p>
            <p className={styles.happened}>{view.detail.happened}</p>
            <p className={styles.next}>{view.detail.next}</p>
          </section>
        )}
      </div>
    </Dialog>
  );
}
