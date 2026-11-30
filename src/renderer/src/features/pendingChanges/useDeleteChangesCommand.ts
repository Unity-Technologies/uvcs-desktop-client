import { Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { useCommands, type Command } from '../../app/commands/commandStore';
import { useKeymap } from '../../lib/keymapStore';
import { hotkey } from '../../lib/shortcutRegistry';
import { changesToDelete, deleteChanges } from './pendingChangeOperations';

/** The command that deletes the files selected in Changes, on the key Files deletes with. */
export function deleteChangesCommand(workspacePath: string, selected: PendingChange[], metaOf?: (change: PendingChange) => PendingChange | undefined): Command {
  const deletable = changesToDelete(selected, metaOf);
  return {
    id: 'changes.delete',
    group: 'Changes',
    label: 'Delete selected files…',
    icon: Trash2,
    shortcut: hotkey('deleteFile'),
    disabled: deletable.rows.length === 0,
    run: () => deletable.rows.length > 0 && void deleteChanges(workspacePath, deletable.changes, deletable.rows),
  };
}

export function useDeleteChangesCommand(workspacePath: string, selected: PendingChange[], metaOf: (change: PendingChange) => PendingChange | undefined): void {
  const keymap = useKeymap();
  const commands = useMemo(() => [deleteChangesCommand(workspacePath, selected, metaOf)], [keymap, workspacePath, selected, metaOf]);
  useCommands(commands);
}
