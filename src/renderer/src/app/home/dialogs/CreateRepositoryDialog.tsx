import { useCallback, useMemo, useState } from 'react';
import type { UnityProject } from '@shared/domain/repository';
import { ChoiceField } from '../../../components/pick/ChoiceField';
import { ServerPicker } from '../../../components/ServerPicker';
import { Button } from '../../../ui/Button';
import { Checkbox } from '../../../ui/Checkbox';
import { Dialog } from '../../../ui/dialog/Dialog';
import { openDialog } from '../../../ui/dialog/dialogStore';
import { TextField } from '../../../ui/TextField';
import { toast } from '../../../ui/toast/toastStore';
import { useProjects, useRepositories, useWorkspaceList } from '../../workspace/workspaceQueries';
import { useDefaultWorkspaceRoot } from '../useDefaultWorkspaceRoot';
import { createNewRepository } from './createNewRepository';
import { formProject, newRepositoryOf, newRepositoryWorkspace } from './newRepositoryForm';
import { projectRow, projectTrigger } from '../pickFilterRows';
import { matchingProjects, projectChoices, type ProjectChoice } from '../repositoryProjects';
import { LocationField } from './LocationField';

interface CreateRepositoryOptions {
  server: string;
  /** The Unity project the repositories list shows, which the repository is created in unless another is picked. */
  project?: string | null;
  /** Called with the new workspace path when the user also asked for a workspace. */
  onWorkspaceCreated: (workspacePath: string) => void;
}

const NO_PROJECTS: UnityProject[] = [];

export function openCreateRepositoryDialog(options: CreateRepositoryOptions): void {
  openDialog((close) => <CreateRepositoryDialog {...options} onClose={close} />);
}

function CreateRepositoryDialog({ server: initialServer, project: shownProject, onWorkspaceCreated, onClose }: CreateRepositoryOptions & { onClose: () => void }) {
  const { data: workspaces } = useWorkspaceList();
  const root = useDefaultWorkspaceRoot();

  const [server, setServer] = useState(initialServer);
  const [name, setName] = useState('');
  const [withWorkspace, setWithWorkspace] = useState(true);
  const [typedWorkspaceName, setTypedWorkspaceName] = useState<string>();
  const [chosenPath, setChosenPath] = useState<string>();
  const [creating, setCreating] = useState(false);
  /** Created by a try whose workspace failed: trying again creates only the workspace. */
  const [created, setCreated] = useState<string>();
  const { data: repositories } = useRepositories(server);
  const { data: projects = NO_PROJECTS } = useProjects(server);
  const projectNames = useMemo(() => projects.map((listed) => listed.name), [projects]);
  // Undefined until picked: the dialog starts on the project the list shows, once the server's projects are read.
  const [pickedProject, setPickedProject] = useState<string | null>();
  const project = formProject(pickedProject, shownProject, projectNames);
  const choices = useMemo(() => projectChoices(projects, repositories ?? []), [projects, repositories]);
  const projectRowsFor = useCallback((search: string) => matchingProjects(choices, search), [choices]);
  const pickedProjectRow = projects.find((listed) => listed.name === project) ?? null;
  const repository = newRepositoryOf({ name, project, projects: projectNames, takenNames: (repositories ?? []).map((listed) => listed.name) });

  const workspace = newRepositoryWorkspace({ repositoryName: name, typedName: typedWorkspaceName, workspaceNames: (workspaces ?? []).map((listed) => listed.name), chosenPath, root });
  const nameTaken = !created && repository.nameTaken;
  const workspaceReady = !withWorkspace || Boolean(workspace.name.trim() && workspace.path && !workspace.nameTaken);
  const canCreate = Boolean(name.trim() && !nameTaken && !repository.needsProject && workspaceReady && !creating);
  const changeServer = (next: string): void => {
    setServer(next);
    setPickedProject(undefined);
  };

  const create = async (): Promise<void> => {
    if (!canCreate) return;
    setCreating(true);
    const outcome = await createNewRepository({
      server,
      name: repository.fullName,
      created,
      workspace: withWorkspace ? { name: workspace.name.trim(), path: workspace.path } : undefined,
    });
    if (outcome.kind === 'failed') {
      if (outcome.createdRepository) setCreated(outcome.createdRepository);
      toast.error(outcome.title, outcome.error);
      setCreating(false);
      return;
    }
    onClose();
    if (outcome.workspace) onWorkspaceCreated(outcome.workspace.path);
    else toast.success(`Created ${outcome.repositorySpec}`);
  };

  return (
    <Dialog
      title="New repository"
      width={540}
      onClose={onClose}
      onSubmit={() => void create()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!canCreate} loading={creating}>
            {created ? 'Create workspace' : 'Create repository'}
          </Button>
        </>
      }
    >
      <ServerPicker value={server} onChange={changeServer} readOnly={Boolean(created)} />
      {repository.asksProject && (
        <ChoiceField<ProjectChoice>
          label="Project"
          picked={pickedProjectRow ? projectTrigger(pickedProjectRow) : undefined}
          placeholder="Choose a project"
          rowsFor={projectRowsFor}
          rowOf={(choice) => projectRow(choice, pickedProjectRow)}
          onPick={(choice) => setPickedProject(choice.name)}
          rowsLabel="Projects"
          searchPlaceholder="Find a project"
          empty="No projects match"
          readOnly={Boolean(created)}
        />
      )}
      <TextField
        label="Repository name"
        value={name}
        readOnly={Boolean(created)}
        error={nameTaken ? 'There is already a repository with this name.' : undefined}
        onChange={(event) => setName(event.target.value)}
        autoFocus
      />
      {!created && (
        <Checkbox label="Also create a workspace to start working right away" checked={withWorkspace} onChange={setWithWorkspace} />
      )}
      {withWorkspace && (
        <>
          <TextField
            label="Workspace name"
            value={workspace.name}
            onChange={(event) => setTypedWorkspaceName(event.target.value)}
            error={workspace.nameTaken ? 'There is already a workspace with this name.' : undefined}
          />
          <LocationField path={workspace.path} onChange={setChosenPath} pickerTitle="Choose the workspace folder" pickerFolder={root} />
        </>
      )}
    </Dialog>
  );
}
