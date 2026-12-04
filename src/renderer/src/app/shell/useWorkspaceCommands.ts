import { ArchiveRestore, ArrowDownToLine, CodeXml, Copy, ExternalLink, FolderDown, FolderGit2, FolderSearch, HardDriveDownload, Pause, Play, SquareTerminal } from 'lucide-react';
import { useMemo } from 'react';
import { defaultEditor, defaultTerminal, useExternalApps } from '../../components/externalApps/externalApps';
import { openInEditor } from '../../components/externalApps/externalAppOperations';
import { openRestoreDeleted } from '../../features/deletedItems/RestoreDeletedDialog';
import { openChooseDownloads } from '../../features/partialWorkspace/ChooseDownloadsDialog';
import { choosesDownloads, downloadsWholeBranch } from '../../features/partialWorkspace/workspaceDownloads';
import { openTaskWorkspaceDialog } from '../../features/taskWorkspace/TaskWorkspaceDialog';
import { OPEN_IN_FILE_MANAGER_LABEL } from '../../lib/platform';
import { hotkey } from '../../lib/shortcutRegistry';
import { useCommands, type Command } from '../commands/commandStore';
import { useSettings, useUpdateSettings } from '../settings/useSettings';
import { useWorkspaceInfo, useWorkspacePath } from '../workspace/useWorkspace';
import { copyWorkspacePath, openTerminalIn, openWorkspaceInFileManager } from '../workspace/workspaceShellActions';
import { downloadWholeBranch, updateUnlessUpToDate } from './workspaceOperations';
import { useKeymap } from '../../lib/keymapStore';
import { useIssueReferences } from '../../components/issues/useIssueTrackers';
import { branchWorkedOn } from '../../components/workingObject';
import { TRACKER_GRAMMARS } from '@shared/issueTrackers/trackerGrammars';
import { openIssue, openIssueLabel } from '../../components/issues/openIssueAction';

/** Commands only a workspace has, beside every place's (`usePlaceCommands`): its files on disk, updating them, choosing which it downloads (`choosesDownloads`) and downloading the whole branch (`downloadsWholeBranch`). */
export function useWorkspaceCommands(): void {
  const workspacePath = useWorkspacePath();
  const workspace = useWorkspaceInfo().data;
  const selector = workspace?.selector;
  const offersDownloads = choosesDownloads(workspace?.kind, selector);
  const offersWholeBranch = downloadsWholeBranch(workspace?.kind, selector);
  const { autoRefresh } = useSettings();
  const updateSettings = useUpdateSettings();
  const apps = useExternalApps();
  const editor = defaultEditor(apps);
  const terminal = defaultTerminal(apps);
  // The issue the branch the workspace is on is for, as its name says: opened from anywhere, with no branch selected.
  const issues = useIssueReferences();
  const branch = branchWorkedOn(selector);
  const issue = (branch && issues?.issueOfBranch(branch)) || null;

  const keymap = useKeymap();
  const commands = useMemo<Command[]>(
    () => [
      {
        id: 'workspace.update',
        group: 'Workspace',
        label: 'Update workspace',
        icon: ArrowDownToLine,
        shortcut: hotkey('updateWorkspace'),
        run: () => void updateUnlessUpToDate(workspacePath),
      },
      {
        id: 'workspace.autoRefresh',
        group: 'Workspace',
        label: autoRefresh ? 'Pause automatic refresh' : 'Resume automatic refresh',
        icon: autoRefresh ? Pause : Play,
        keywords: ['refresh', 'watch', 'live'],
        run: () => updateSettings({ autoRefresh: !autoRefresh }),
      },
      {
        id: 'workspace.restoreDeleted',
        group: 'Workspace',
        label: 'Restore deleted files…',
        icon: ArchiveRestore,
        keywords: ['deleted', 'removed', 'recover', 'undelete', 'trash', 'lost'],
        run: () => openRestoreDeleted(workspacePath),
      },
      // A partial workspace chooses its files; a standard one on a branch too, and becomes partial.
      ...(offersDownloads
        ? [
            {
              id: 'workspace.chooseDownloads',
              group: 'Workspace',
              label: 'Choose what to download…',
              icon: FolderDown,
              keywords: ['partial', 'convert', 'download', 'load', 'unload'],
              run: () => openChooseDownloads(workspacePath),
            },
          ]
        : []),
      // A partial workspace becomes standard again.
      ...(offersWholeBranch && selector
        ? [
            {
              id: 'workspace.downloadWholeBranch',
              group: 'Workspace',
              label: 'Download the whole branch…',
              icon: HardDriveDownload,
              keywords: ['standard', 'full', 'convert', 'partial', 'download', 'everything'],
              run: () => void downloadWholeBranch(workspacePath, selector),
            },
          ]
        : []),
      ...(issue && issues
        ? [
            {
              id: 'workspace.openIssue',
              group: 'Workspace',
              label: openIssueLabel(issues, issue),
              icon: ExternalLink,
              keywords: ['issue', 'task', 'ticket', 'branch', TRACKER_GRAMMARS[issues.kind].name.toLowerCase()],
              run: () => openIssue(issues, issue),
            },
          ]
        : []),
      {
        id: 'workspace.newForTask',
        group: 'Workspace',
        label: 'New workspace for a task…',
        icon: FolderGit2,
        keywords: ['agent', 'branch', 'parallel', 'worktree'],
        run: () => openTaskWorkspaceDialog({ workspacePath }),
      },
      ...(editor?.opensFolders
        ? [
            {
              id: 'workspace.openInEditor',
              group: 'Workspace',
              label: `Open workspace in ${editor.name}`,
              icon: CodeXml,
              shortcut: hotkey('openInEditor'),
              keywords: ['editor', 'ide', 'code'],
              run: () => void openInEditor(workspacePath),
            },
          ]
        : []),
      {
        id: 'workspace.openTerminal',
        group: 'Workspace',
        label: terminal ? `Open workspace in ${terminal.name}` : 'Open terminal here',
        icon: SquareTerminal,
        keywords: ['terminal', 'shell', 'console', 'agent'],
        run: () => openTerminalIn(workspacePath),
      },
      {
        id: 'workspace.openInFileManager',
        group: 'Workspace',
        label: OPEN_IN_FILE_MANAGER_LABEL,
        icon: FolderSearch,
        shortcut: hotkey('openInFileManager'),
        keywords: ['folder', 'directory', 'file manager', 'reveal', 'show'],
        run: () => openWorkspaceInFileManager(workspacePath),
      },
      {
        id: 'workspace.copyPath',
        group: 'Workspace',
        label: 'Copy workspace path',
        icon: Copy,
        keywords: ['folder', 'directory'],
        run: () => copyWorkspacePath(workspacePath),
      },
    ],
    [keymap, workspacePath, offersDownloads, offersWholeBranch, selector, autoRefresh, updateSettings, editor, terminal, issue, issues],
  );

  useCommands(commands);
}
