import { useCallback, useMemo } from 'react';
import { useServers } from '../app/workspace/workspaceQueries';
import { useSettings } from '../app/settings/useSettings';
import { ChoiceField } from './pick/ChoiceField';
import { matchingServers, serverChoices, serverRow, serverTrigger, type ServerChoice } from './serverChoices';

interface ServerPickerProps {
  value: string;
  onChange: (server: string) => void;
  /** Fixed by what opened the dialog: shown, never changed. */
  readOnly?: boolean;
}

/** One of the servers the user is signed in to, named and ordered as the home sidebar lists them, found by typing. */
export function ServerPicker({ value, onChange, readOnly }: ServerPickerProps) {
  const choices = useServerChoices();
  const rowsFor = useCallback((search: string) => matchingServers(choices, search), [choices]);

  return (
    <ChoiceField<ServerChoice>
      label="Server"
      picked={serverTrigger(value)}
      placeholder="Choose a server"
      rowsFor={rowsFor}
      rowOf={(choice) => serverRow(choice, value)}
      onPick={(choice) => onChange(choice.server)}
      rowsLabel="Servers"
      searchPlaceholder="Find a server"
      empty="No servers match"
      readOnly={readOnly}
    />
  );
}

/** The servers to pick from, in the picker's order (`serverChoices`); none until they are read. */
export function useServerChoices(): ServerChoice[] {
  const { data: servers } = useServers();
  const { favoriteOrganizations } = useSettings();
  return useMemo(() => serverChoices(servers ?? [], favoriteOrganizations), [servers, favoriteOrganizations]);
}
