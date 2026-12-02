import { useCallback } from 'react';
import { ChoiceField } from './pick/ChoiceField';
import { matchingServers, serverRow, serverTrigger, type ServerChoice } from './serverChoices';
import { useServerChoices } from './useServerChoices';

interface ServerPickerProps {
  /** None while the servers are being read, before the dialog knows where it starts. */
  value: string | undefined;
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
      picked={value === undefined ? undefined : serverTrigger(value)}
      placeholder="Choose a server"
      rowsFor={rowsFor}
      rowOf={(choice) => serverRow(choice, value ?? '')}
      onPick={(choice) => onChange(choice.server)}
      rowsLabel="Servers"
      searchPlaceholder="Find a server"
      empty="No servers match"
      readOnly={readOnly}
    />
  );
}
