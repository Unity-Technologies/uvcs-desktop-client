import { CodeXml, FolderOpen } from 'lucide-react';
import { openWorkspaceInFileManager } from '../../../app/workspace/workspaceShellActions';
import { appIcon } from '../../../components/externalApps/appIcon';
import { openInEditor } from '../../../components/externalApps/externalAppOperations';
import { defaultEditor, useExternalApps } from '../../../components/externalApps/externalApps';
import { FILE_MANAGER_NAME, OPEN_IN_FILE_MANAGER_LABEL } from '../../../lib/platform';
import { hotkey } from '../../../lib/shortcutRegistry';
import { Button } from '../../../ui/Button';
import { Kbd } from '../../../ui/Kbd';
import { SuggestionRow } from '../../../ui/SuggestionList';
import styles from './NothingPending.module.css';

/**
 * The rows that open the workspace's folder, always under the next step: in the user's editor (when it opens folders),
 * and in the OS's file manager. Each shows its shortcut.
 */
export function WorkspaceShortcuts({ workspacePath }: { workspacePath: string }) {
  const editor = defaultEditor(useExternalApps());
  const EditorIcon = (editor && appIcon(editor)) ?? CodeXml;
  return (
    <>
      {editor?.opensFolders && (
        <SuggestionRow
          icon={<EditorIcon size={16} />}
          tone="neutral"
          title={`Open the workspace in ${editor.name}`}
          detail={<HowElse shortcut={hotkey('openInEditor')} />}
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
        detail={<HowElse shortcut={hotkey('openInFileManager')} />}
        actions={
          <Button size="small" onClick={() => openWorkspaceInFileManager(workspacePath)} data-tip={OPEN_IN_FILE_MANAGER_LABEL} data-tip-shortcut={hotkey('openInFileManager')}>
            Open
          </Button>
        }
      />
    </>
  );
}

/** Where else it's done: the File menu, and its shortcut while it has one. */
function HowElse({ shortcut }: { shortcut: string | undefined }) {
  if (!shortcut) return <>Also in the File menu</>;
  return (
    <span className={styles.howElse}>
      File menu or <Kbd keys={shortcut} />
    </span>
  );
}
