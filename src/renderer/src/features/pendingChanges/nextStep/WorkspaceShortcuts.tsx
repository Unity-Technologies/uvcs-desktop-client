import { CodeXml, FolderOpen, GitBranchPlus } from 'lucide-react';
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
import styles from './NothingPending.module.css';

/**
 * The rows always under the next step: start a new task on a branch (the workflow Changes keeps offering), and open the
 * workspace's folder in the user's editor (when it opens folders) or the OS's file manager. Each shows its shortcut.
 */
export function WorkspaceShortcuts({ workspace }: { workspace: WorkspaceInfo }) {
  const workspacePath = workspace.path;
  const editor = defaultEditor(useExternalApps());
  const EditorIcon = (editor && appIcon(editor)) ?? CodeXml;
  return (
    <>
      <SuggestionRow
        icon={<GitBranchPlus size={16} />}
        tone="neutral"
        title="Start a new task on its own branch"
        detail={<HowElse menu="Branch" shortcut={hotkey('newBranch')} />}
        actions={
          <Button size="small" icon={<GitBranchPlus size={13} />} onClick={() => void newBranchFromWorkspace(workspace)} data-tip="New branch" data-tip-shortcut={hotkey('newBranch')}>
            New branch…
          </Button>
        }
      />
      {editor?.opensFolders && (
        <SuggestionRow
          icon={<EditorIcon size={16} />}
          tone="neutral"
          title={`Open the workspace in ${editor.name}`}
          detail={<HowElse menu="File" shortcut={hotkey('openInEditor')} />}
          actions={
            <Button size="small" onClick={() => void openInEditor(workspacePath)} data-tip={`Open in ${editor.name}`} data-tip-shortcut={hotkey('openInEditor')}>
              Open
            </Button>
          }
        />
      )}
      <SuggestionRow
        icon={<FolderOpen size={16} />}
        tone="neutral"
        title={`See the workspace's files in ${FILE_MANAGER_NAME}`}
        detail={<HowElse menu="File" shortcut={hotkey('openInFileManager')} />}
        actions={
          <Button size="small" onClick={() => openWorkspaceInFileManager(workspacePath)} data-tip={OPEN_IN_FILE_MANAGER_LABEL} data-tip-shortcut={hotkey('openInFileManager')}>
            Open
          </Button>
        }
      />
    </>
  );
}

/** Where else it's done: its menu, and its shortcut while it has one. */
function HowElse({ menu, shortcut }: { menu: string; shortcut: string | undefined }) {
  if (!shortcut) return <>Also in the {menu} menu</>;
  return (
    <span className={styles.howElse}>
      {menu} menu or <Kbd keys={shortcut} />
    </span>
  );
}
