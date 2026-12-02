import { CodeXml, FolderOpen } from 'lucide-react';
import { openWorkspaceInFileManager } from '../../../app/workspace/workspaceShellActions';
import { appIcon } from '../../../components/externalApps/appIcon';
import { openInEditor } from '../../../components/externalApps/externalAppOperations';
import { defaultEditor, useExternalApps } from '../../../components/externalApps/externalApps';
import { OPEN_IN_FILE_MANAGER_LABEL } from '../../../lib/platform';
import { hotkey } from '../../../lib/shortcutRegistry';
import { Button } from '../../../ui/Button';
import styles from './NothingPending.module.css';

/** Two quiet ways into the workspace's files, always under Changes' empty state: the user's editor, and the OS's file manager. */
export function WorkspaceShortcuts({ workspacePath }: { workspacePath: string }) {
  const editor = defaultEditor(useExternalApps());
  const EditorIcon = (editor && appIcon(editor)) ?? CodeXml;
  return (
    <div className={styles.shortcuts}>
      {editor?.opensFolders && (
        <Button variant="ghost" size="small" icon={<EditorIcon size={14} />} onClick={() => void openInEditor(workspacePath)} data-tip="Open the workspace's folder in your editor" data-tip-shortcut={hotkey('openInEditor')}>
          Open in {editor.name}
        </Button>
      )}
      <Button variant="ghost" size="small" icon={<FolderOpen size={14} />} onClick={() => openWorkspaceInFileManager(workspacePath)} data-tip="Open the workspace's folder" data-tip-shortcut={hotkey('openInFileManager')}>
        {OPEN_IN_FILE_MANAGER_LABEL}
      </Button>
    </div>
  );
}
