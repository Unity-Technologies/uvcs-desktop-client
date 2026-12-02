import { CodeXml, FolderOpen, GitBranchPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { openWorkspaceInFileManager } from '../../../app/workspace/workspaceShellActions';
import { appIcon } from '../../../components/externalApps/appIcon';
import { openInEditor } from '../../../components/externalApps/externalAppOperations';
import { defaultEditor, useExternalApps } from '../../../components/externalApps/externalApps';
import { FILE_MANAGER_NAME, OPEN_IN_FILE_MANAGER_LABEL } from '../../../lib/platform';
import { hotkey } from '../../../lib/shortcutRegistry';
import { Button } from '../../../ui/Button';
import { Kbd } from '../../../ui/Kbd';
import { SuggestionRow } from '../../../ui/SuggestionList';
import { newBranchFromWorkspace } from '../../branches/newBranchFromWorkspace';
import { howElseOf, workspaceShortcutRowsOf, type WorkspaceShortcutId } from './workspaceShortcutRows';
import styles from './NothingPending.module.css';

/** The rows always under the next step (`workspaceShortcutRowsOf`), each with where else it's done and its keys. */
/** A button that creates something shows a plus (`newButtonsShowTheirObject.test.ts`); one that opens, none. */
const BUTTON_ICONS: Partial<Record<WorkspaceShortcutId, ReactNode>> = { newBranch: <GitBranchPlus size={13} /> };

export function WorkspaceShortcuts({ workspace }: { workspace: WorkspaceInfo }) {
  const editor = defaultEditor(useExternalApps());
  const EditorIcon = (editor && appIcon(editor)) ?? CodeXml;
  const icons: Record<WorkspaceShortcutId, ReactNode> = {
    newBranch: <GitBranchPlus size={16} />,
    openInEditor: <EditorIcon size={16} />,
    openInFileManager: <FolderOpen size={16} />,
  };
  const run: Record<WorkspaceShortcutId, () => void> = {
    newBranch: () => void newBranchFromWorkspace(workspace),
    openInEditor: () => void openInEditor(workspace.path),
    openInFileManager: () => openWorkspaceInFileManager(workspace.path),
  };

  return workspaceShortcutRowsOf({ editor, fileManager: FILE_MANAGER_NAME, openInFileManager: OPEN_IN_FILE_MANAGER_LABEL }).map((row) => {
    const keys = hotkey(row.shortcutId);
    const howElse = howElseOf(row.menu, keys);
    return (
      <SuggestionRow
        key={row.id}
        icon={icons[row.id]}
        tone="neutral"
        title={row.title}
        detail={
          <span className={styles.howElse}>
            {howElse.words} {howElse.keys && <Kbd keys={howElse.keys} />}
          </span>
        }
        actions={
          <Button size="small" icon={BUTTON_ICONS[row.id]} onClick={run[row.id]} data-tip={row.buttonTip} data-tip-shortcut={keys}>
            {row.button}
          </Button>
        }
      />
    );
  });
}
