import type { WorkspaceKind } from '@shared/domain/workspace';
import { useState } from 'react';
import { api } from '../../../api/client';
import { splitRepositorySpec } from '../../../lib/servers';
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
import { createNewWorkspace } from './createNewWorkspace';
import styles from './HomeDialogs.module.css';
import { LocationField } from './LocationField';
import { RepositoryNamePicker } from './RepositoryNamePicker';
import { useStartingServer } from './useStartingServer';
import {
  DYNAMIC_WORKSPACES_URL,
  downloadCards,
  downloadSummary,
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

function CreateWorkspaceDialog({ repository: initialRepository, path: initialPath, onCreated, onClose }: CreateWorkspaceOptions & { onClose: () => void }) {
  const { data: workspaces } = useWorkspaceList();
  const root = useDefaultWorkspaceRoot();

  const startingServer = useStartingServer();
  // Undefined until picked: the dialog starts on the server at hand, once the servers are read.
  const [pickedServer, setServer] = useState<string>();
  const server = initialRepository ? splitRepositorySpec(initialRepository.spec).server : (pickedServer ?? startingServer);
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

  const form = newWorkspaceFormOf({
    server,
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

  const create = async (): Promise<void> => {
    if (!form.canCreate || !form.repository) return;
    setCreating(true);
    const outcome = await createNewWorkspace({ name: form.workspaceName.trim(), path: form.path, repository: form.repository, kind: form.kind }, (createdPath) => {
      onClose();
      onCreated(createdPath);
    });
    if (outcome.kind === 'failed') {
      if (outcome.createdRepository) setCreated(outcome.createdRepository);
      toast.error(outcome.title, outcome.error);
      setCreating(false);
    }
  };

  return (
    <Dialog
      title="New workspace"
      description="A workspace is a folder on your computer where you work with a repository's files."
      width={540}
      onClose={onClose}
      onSubmit={() => void create()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!form.canCreate} loading={creating}>
            {form.createsRepository ? 'Create repository and workspace' : 'Create workspace'}
          </Button>
        </>
      }
    >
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
    </Dialog>
  );
}
