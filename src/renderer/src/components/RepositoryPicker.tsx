import { useCallback, useState } from 'react';
import type { RepositorySummary } from '@shared/domain/repository';
import { useRepositories } from '../app/workspace/workspaceQueries';
import { splitRepositorySpec } from '../lib/servers';
import { ChoiceField } from './pick/ChoiceField';
import { repositoryChoices, repositoryRow, repositoryTrigger, type RepositoryChoice } from './repositoryChoices';
import styles from './RepositoryPicker.module.css';
import { ServerPicker } from './ServerPicker';

const NO_REPOSITORIES: RepositorySummary[] = [];

interface RepositoryPickerProps {
  /** Selected repository spec (`name@server`). */
  value: string | null;
  onChange: (repository: RepositorySummary) => void;
  /** Repositories that can't be picked, e.g. the source of a push. */
  exclude?: string;
  label?: string;
  /** Nothing can be picked yet: what the pick is kept for isn't known. */
  disabled?: boolean;
}

/** Picks a server, then one of its repositories, each found by typing. */
export function RepositoryPicker({ value, onChange, exclude, label = 'Repository', disabled = false }: RepositoryPickerProps) {
  const [server, setServer] = useState(() => (value ? splitRepositorySpec(value).server : 'local'));
  const { data: listed, isLoading, error } = useRepositories(server);
  const repositories = listed ?? NO_REPOSITORIES;
  const rowsFor = useCallback((search: string) => repositoryChoices(repositories, search, { offersNew: false, exclude }), [repositories, exclude]);
  const pickedName = value && splitRepositorySpec(value).server === server ? splitRepositorySpec(value).name : '';

  return (
    <div className={styles.picker}>
      <ServerPicker value={server} onChange={setServer} />
      <ChoiceField<RepositoryChoice>
        label={label}
        picked={repositoryTrigger(pickedName, listed)}
        placeholder={isLoading ? 'Loading repositories…' : 'Choose a repository'}
        rowsFor={rowsFor}
        rowOf={(choice) => repositoryRow(choice, pickedName)}
        onPick={(choice) => choice.kind === 'existing' && onChange(choice.repository)}
        rowsLabel="Repositories"
        searchPlaceholder="Find a repository"
        empty="No repositories match"
        loading={isLoading}
        disabled={disabled || Boolean(error)}
        error={error?.message}
      />
    </div>
  );
}
