import { useMemo } from 'react';
import type { RepositorySummary } from '@shared/domain/repository';
import { ChoiceField } from '../../../components/pick/ChoiceField';
import { repositoryChoiceTexts, repositoryPick, repositoryRow, repositoryTrigger, type RepositoryChoice } from '../../../components/repositoryChoices';
import { ServerPicker } from '../../../components/ServerPicker';
import styles from './HomeDialogs.module.css';
import type { NamedRepository, NewWorkspaceForm } from './newWorkspaceForm';

interface RepositoryNamePickerProps {
  /** None while the servers are being read. */
  server: string | undefined;
  onServerChange: (server: string) => void;
  name: string;
  onNameChange: (name: string) => void;
  /** The server's repositories, as read; undefined until then. */
  listed: readonly RepositorySummary[] | undefined;
  /** The repository the caller fixed: both fields show it and can't change. */
  fixed?: NamedRepository;
  /** Why the server's repositories couldn't be read. */
  error?: string;
  form: Pick<NewWorkspaceForm, 'repositoryList' | 'repositoryNote' | 'repositoryLocked'>;
}

function noteText(note: NewWorkspaceForm['repositoryNote']): string | undefined {
  if (!note) return undefined;
  return note.kind === 'creates' ? 'A new repository, created with the workspace.' : `A new repository: there is one named ${note.existingName}.`;
}

/**
 * A server, then a repository: one of the server's, found by typing, or a new one, which the list's last row offers
 * for a name no repository has (`repositoryPick`).
 */
export function RepositoryNamePicker({ server, onServerChange, name, onNameChange, listed, fixed, error, form }: RepositoryNamePickerProps) {
  const pick = useMemo(() => repositoryPick(listed, { offersNew: true }), [listed]);
  const readOnly = Boolean(fixed) || form.repositoryLocked;

  return (
    <div className={styles.repositoryRow}>
      <ServerPicker value={server} onChange={onServerChange} readOnly={readOnly} />
      <ChoiceField<RepositoryChoice>
        label="Repository"
        picked={repositoryTrigger(name, fixed ? [fixed] : listed)}
        placeholder="Choose a repository"
        choices={pick.choices}
        textsOf={repositoryChoiceTexts}
        arrange={pick.arrange}
        rowOf={(choice) => repositoryRow(choice, name)}
        onPick={(choice) => onNameChange(choice.kind === 'new' ? choice.name : choice.repository.name)}
        rowsLabel="Repositories"
        searchPlaceholder="Find a repository, or name a new one"
        empty="No repositories yet. Type a name to create one."
        loading={form.repositoryList === 'loading'}
        disabled={form.repositoryList === 'failed'}
        readOnly={readOnly}
        error={error}
        hint={noteText(form.repositoryNote)}
        autoFocus={!readOnly}
      />
    </div>
  );
}
