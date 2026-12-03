import type { FailedCommand } from '@shared/ipc';

const STOPPED_BY_CONFLICTS = /The update operation detected conflicts/i;

/**
 * `cm update --dontmerge` stopped because local changes collide with incoming ones: files changed on both sides,
 * or files changed locally that the branch deleted or moved. Incoming is where both are sorted out.
 */
export function updateStoppedByConflicts(command: FailedCommand | undefined): boolean {
  return Boolean(command && command.exitCode !== 0 && STOPPED_BY_CONFLICTS.test(command.output));
}

const STOPPED_BY_READ_ONLY_XLINKS = /Read-only Xlinks changes are not currently supported/i;

/**
 * `cm update` refused to move a read-only xlink while the workspace has pending changes (`ReadOnlyXlinkStop`), which
 * Incoming tells before updating when it could read the xlinks' kinds.
 */
export function updateStoppedByReadOnlyXlinks(command: FailedCommand | undefined): boolean {
  return Boolean(command && command.exitCode !== 0 && STOPPED_BY_READ_ONLY_XLINKS.test(command.output));
}
