import { useMemo, useState } from 'react';
import type { RepositorySummary } from '@shared/domain/repository';
import { useRepositories } from '../app/workspace/workspaceQueries';
import { splitRepositorySpec } from '../lib/servers';
import { ChoiceField } from './pick/ChoiceField';
import { repositoryChoiceTexts, repositoryPick, repositoryRow, repositoryTrigger, type RepositoryChoice } from './repositoryChoices';
import styles from './RepositoryPicker.module.css';
import { ServerPicker } from './ServerPicker';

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
  const pick = useMemo(() => repositoryPick(listed, { offersNew: false, exclude }), [listed, exclude]);
  const pickedName = value && splitRepositorySpec(value).server === server ? splitRepositorySpec(value).name : '';

  return (
    <div className={styles.picker}>
      <ServerPicker value={server} onChange={setServer} />
      <ChoiceField<RepositoryChoice>
        label={label}
        picked={repositoryTrigger(pickedName, listed)}
        placeholder={isLoading ? 'Loading repositories…' : 'Choose a repository'}
        choices={pick.choices}
        textsOf={repositoryChoiceTexts}
        arrange={pick.arrange}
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
