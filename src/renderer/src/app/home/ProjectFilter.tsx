import type { UnityProject } from '@shared/domain/repository';
import { PickFilter } from './PickFilter';
import { allProjectsRow, projectRow, projectTrigger } from './pickFilterRows';
import { matchingProjects, type ProjectChoice } from './repositoryProjects';

interface ProjectFilterProps {
  choices: ProjectChoice[];
  /** Every repository of the organization, as "All projects" counts them. */
  repositoryCount: number;
  /** The project shown, none for all projects. */
  project: UnityProject | null;
  onChange: (project: UnityProject | null) => void;
}

/**
 * A Unity organization's project picker: all projects, or one found by name among the many an organization holds,
 * each with how many repositories it has.
 */
export function ProjectFilter({ choices, repositoryCount, project, onChange }: ProjectFilterProps) {
  return (
    <PickFilter
      trigger={projectTrigger(project)}
      name="Project"
      rowsLabel="Projects"
      all={allProjectsRow(repositoryCount, project)}
      choices={choices}
      matching={matchingProjects}
      rowOf={(choice) => projectRow(choice, project)}
      placeholder="Find a project"
      empty="No matching projects"
      onPick={onChange}
    />
  );
}
