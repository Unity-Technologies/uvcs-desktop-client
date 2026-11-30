import { Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { useCommands, type Command } from '../../app/commands/commandStore';
import { useKeymap } from '../../lib/keymapStore';
import { hotkey } from '../../lib/shortcutRegistry';
import { changesToDelete, deleteChanges } from './pendingChangeOperations';

/** The command that deletes the added files selected in Changes, on the key Files deletes with. */
export function deleteChangesCommand(workspacePath: string, selected: PendingChange[], metaOf?: (change: PendingChange) => PendingChange | undefined): Command {
  const added = changesToDelete(selected, metaOf);
  return {
    id: 'changes.deleteAdded',
    group: 'Changes',
    label: 'Delete selected added files…',
    icon: Trash2,
    shortcut: hotkey('deleteFile'),
    disabled: added.rows.length === 0,
    run: () => added.rows.length > 0 && void deleteChanges(workspacePath, added.changes, added.rows),
  };
}

export function useDeleteChangesCommand(workspacePath: string, selected: PendingChange[], metaOf: (change: PendingChange) => PendingChange | undefined): void {
  const keymap = useKeymap();
  const commands = useMemo(() => [deleteChangesCommand(workspacePath, selected, metaOf)], [keymap, workspacePath, selected, metaOf]);
  useCommands(commands);
}
