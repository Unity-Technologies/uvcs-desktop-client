import type { WorkspaceKind } from '@shared/domain/workspace';
import { useRef, useState } from 'react';
import { api } from '../../../api/client';
import { Button } from '../../../ui/Button';
import { Checkbox } from '../../../ui/Checkbox';
import { DetailsDisclosure } from '../../../ui/DetailsDisclosure';
import { Dialog } from '../../../ui/dialog/Dialog';
import { openDialog } from '../../../ui/dialog/dialogStore';
import { OptionCards } from '../../../ui/OptionCards';
import { TextField } from '../../../ui/TextField';
import { toast } from '../../../ui/toast/toastStore';
import { useCanCreateDynamicWorkspaces, useRepositories, useWorkspaceList } from '../../workspace/workspaceQueries';
import { useDefaultWorkspaceRoot } from '../useDefaultWorkspaceRoot';
import { createNewWorkspace, type NewWorkspace } from './createNewWorkspace';
import styles from './HomeDialogs.module.css';
import { LocationField } from './LocationField';
import { RepositoryNamePicker } from './RepositoryNamePicker';
import { PickFoldersPage } from './PickFoldersPage';
import { canCreatePicked, pickPageDescription, pickPageHeight, picksFor, type FolderPicks } from './pickFolders';
import { useNewWorkspaceFolders } from './useNewWorkspaceFolders';
import { useStartingServer } from './useStartingServer';
import {
  DYNAMIC_WORKSPACES_URL,
  dialogServer,
  downloadCards,
  downloadSummary,
  firstPageButton,
  initialRepositoryName,
  kindForDownloads,
  newWorkspaceFormOf,
  repositoriesToName,
  serverToList,
  toggledKind,
  type NamedRepository,
} from './newWorkspaceForm';

interface CreateWorkspaceOptions {
  repository?: NamedRepository;
  /** A folder the user already chose, e.g. by dropping it on the window. */
  path?: string;
  onCreated: (workspacePath: string) => void;
}

export function openCreateWorkspaceDialog(options: CreateWorkspaceOptions): void {
  openDialog((close) => <CreateWorkspaceDialog {...options} onClose={close} />);
}

const DESCRIPTION = "A workspace is a folder on your computer where you work with a repository's files.";

/**
 * Two pages: what to create, and, for a workspace that downloads only the folders picked, the folders. Nothing is
 * created until the last page's Create workspace: Back and Cancel leave nothing behind, and Back keeps everything as it
 * was on both pages.
 */
function CreateWorkspaceDialog({ repository: initialRepository, path: initialPath, onCreated, onClose }: CreateWorkspaceOptions & { onClose: () => void }) {
  const { data: workspaces } = useWorkspaceList();
  const root = useDefaultWorkspaceRoot();

  const startingServer = useStartingServer();
  // Undefined until picked: the dialog starts on the server at hand, once the servers are read.
  const [pickedServer, setServer] = useState<string>();
  const server = dialogServer(initialRepository, pickedServer, startingServer);
  const [repositoryName, setRepositoryName] = useState(() => initialRepositoryName(initialRepository, initialPath));
  const [created, setCreated] = useState<string>();
  const [typedName, setTypedName] = useState<string>();
  const [chosenPath, setChosenPath] = useState(initialPath);
  const [kindChosen, setKindChosen] = useState<WorkspaceKind>('standard');
  const [creating, setCreating] = useState(false);
  // Folded: most people take the whole branch, and the line says what's chosen (`downloadSummary`).
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const { data: dynamicAvailable = false } = useCanCreateDynamicWorkspaces();
  const { data: listed, error } = useRepositories(serverToList(server, initialRepository));
  const repositories = repositoriesToName(initialRepository, listed);

  // The folder page: what's picked there is kept while the user goes back and forth.
  const [page, setPage] = useState<'details' | 'folders'>('details');
  const [kept, setPicks] = useState<FolderPicks>();
  const [query, setQuery] = useState('');
  const firstPage = useRef<HTMLDivElement>(null);
  const [firstPageHeight, setFirstPageHeight] = useState<number>();

  const form = newWorkspaceFormOf({
    server: server ?? '',
    repositoryName,
    repositories,
    repositoriesFailed: Boolean(error),
    created,
    typedName,
    initialPath,
    workspaceNames: (workspaces ?? []).map((workspace) => workspace.name),
    chosenPath,
    root,
    dynamicAvailable,
    kindChosen,
    creating,
  });
  const spec = form.repository?.kind === 'existing' ? form.repository.spec : '';
  const picks = picksFor(kept, spec);
  const folders = useNewWorkspaceFolders(spec, picks, query, page === 'folders');

  const create = async (workspace: NewWorkspace): Promise<void> => {
    setCreating(true);
    const outcome = await createNewWorkspace(workspace, (createdPath) => {
      onClose();
      onCreated(createdPath);
    });
    if (outcome.kind === 'opened') return;
    if (outcome.kind === 'failed') {
      if (outcome.createdRepository) setCreated(outcome.createdRepository);
      toast.error(outcome.title, outcome.error);
    }
    setCreating(false);
  };

  const submitFirstPage = (): void => {
    if (!form.canCreate || !form.repository) return;
    if (form.picksFolders) {
      setFirstPageHeight(firstPage.current?.offsetHeight);
      setPicks(picks);
      setPage('folders');
      return;
    }
    // Picking folders is offered only for an existing repository, so what's created here downloads the whole branch.
    void create({ name: form.workspaceName.trim(), path: form.path, repository: form.repository, kind: form.dynamic ? 'dynamic' : 'standard' });
  };

  const createPicked = (): void => {
    if (form.repository?.kind !== 'existing') return;
    void create({ name: form.workspaceName.trim(), path: form.path, repository: form.repository, kind: 'partial', downloads: folders.paths });
  };

  // One dialog for both pages, so moving between them changes what it shows, never the dialog itself.
  const onFolders = page === 'folders';
  return (
    <Dialog
      title="New workspace"
      description={onFolders ? pickPageDescription(repositoryName) : DESCRIPTION}
      width={540}
      onClose={onClose}
      onSubmit={onFolders ? undefined : submitFirstPage}
      footer={
        onFolders ? (
          <>
            <Button className={styles.backButton} onClick={() => setPage('details')} disabled={creating}>
              Back
            </Button>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={!canCreatePicked(folders.paths, creating, folders.awaitingReads)} loading={creating} onClick={createPicked}>
              Create workspace
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!form.canCreate} loading={creating}>
              {firstPageButton(form)}
            </Button>
          </>
        )
      }
    >
      {onFolders ? (
        <PickFoldersPage
          folders={folders}
          picks={picks}
          onPicksChange={(update) => setPicks((current) => update(picksFor(current, spec)))}
          query={query}
          onQueryChange={setQuery}
          height={pickPageHeight(firstPageHeight)}
        />
      ) : (
        <div ref={firstPage} className={styles.page}>
          <RepositoryNamePicker
            server={server}
            onServerChange={setServer}
            name={repositoryName}
            onNameChange={setRepositoryName}
            listed={listed}
            fixed={initialRepository}
            error={error?.message}
            form={form}
          />
          <TextField
            label="Workspace name"
            value={form.workspaceName}
            onChange={(event) => setTypedName(event.target.value)}
            error={form.workspaceNameTaken ? 'There is already a workspace with this name.' : undefined}
            autoFocus={Boolean(initialRepository)}
          />
          <LocationField path={form.path} onChange={setChosenPath} pickerTitle="Choose the workspace folder" pickerFolder={root} />
          <DetailsDisclosure open={downloadsOpen} onToggle={() => setDownloadsOpen((open) => !open)}>
            What to download: {downloadSummary(form)}
          </DetailsDisclosure>
          {downloadsOpen && (
            <>
              <OptionCards
                label="What to download"
                cards={downloadCards(form)}
                value={form.downloads}
                onChange={(choice) => setKindChosen((current) => kindForDownloads(current, choice))}
              />
              {form.offersDynamic && (
                <div className={styles.choiceRow}>
                  <Checkbox
                    label="Make this workspace dynamic (alpha)"
                    checked={form.dynamic}
                    disabled={form.dynamicDisabled}
                    onChange={(checked) => setKindChosen((current) => toggledKind(current, 'dynamic', checked))}
                  />
                  <Button variant="ghost" size="small" onClick={() => void api.system.openExternal(DYNAMIC_WORKSPACES_URL)}>
                    Learn more
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
