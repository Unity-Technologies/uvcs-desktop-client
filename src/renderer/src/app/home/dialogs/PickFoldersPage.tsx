import { DownloadPicker } from '../../../features/partialWorkspace/DownloadPicker';
import { withCheckToggled, withExpandToggled, withFoundToggled, withRevealed } from '../../../features/partialWorkspace/downloadPicks';
import { rootFailure } from '../../../features/partialWorkspace/downloadTreeReads';
import { Button } from '../../../ui/Button';
import { Spinner } from '../../../ui/Spinner';
import styles from './HomeDialogs.module.css';
import { bulkPick, EMPTY_REPOSITORY_NOTE, pickSummary, type FolderPicks } from './pickFolders';
import type { useNewWorkspaceFolders } from './useNewWorkspaceFolders';

interface PickFoldersPageProps {
  folders: ReturnType<typeof useNewWorkspaceFolders>;
  picks: FolderPicks;
  onPicksChange: (update: (picks: FolderPicks) => FolderPicks) => void;
  /** The first page's height (`pickPageHeight`), so the dialog keeps its size. */
  height: number;
}

/** The New workspace dialog's folder page: the tree of /main to tick what the workspace downloads, and how much is picked. */
export function PickFoldersPage({ folders, picks, onPicksChange, height }: PickFoldersPageProps) {
  const { tree, status, failures, rows, paths, search } = folders;
  const bulk = bulkPick(tree, picks.choices);
  return (
    <div className={styles.pickPage} style={{ height }}>
      {status === 'loading' && (
        <div className={styles.pickMessage}>
          <Spinner size={14} />
        </div>
      )}
      {status === 'failed' && <div className={styles.pickMessage}>{rootFailure(failures)}</div>}
      {status === 'empty' && <div className={styles.pickMessage}>{EMPTY_REPOSITORY_NOTE}</div>}
      {status === 'ready' && (
        <>
          <DownloadPicker
            label="Folders and files to download"
            rows={rows}
            tree={tree}
            choices={picks.choices}
            failures={failures}
            selected={picks.selected}
            showsChanges={false}
            searchable
            query={picks.query}
            onQueryChange={(query) => onPicksChange((current) => ({ ...current, query }))}
            search={search}
            frameClassName={styles.pickFrame}
            onSelect={(path) => onPicksChange((current) => ({ ...current, selected: path }))}
            onToggleExpanded={(path) => onPicksChange((current) => withExpandToggled(current, path))}
            onToggleChecked={(path) => onPicksChange((current) => withCheckToggled(current, path, tree))}
            onToggleFound={(path) => onPicksChange((current) => withFoundToggled(current, path, tree))}
            onReveal={(path) => onPicksChange((current) => withRevealed(current, path))}
          />
          <div className={styles.pickBar}>
            <span>{pickSummary(paths)}</span>
            {bulk && (
              <Button variant="ghost" size="small" onClick={() => onPicksChange((current) => ({ ...current, choices: bulk.choices }))}>
                {bulk.label}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
