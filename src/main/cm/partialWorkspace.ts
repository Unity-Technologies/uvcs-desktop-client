import type { PartialRule } from '@shared/domain/workspace';

/**
 * Changes what a partial workspace has loaded (run in it): `+/<path>` loads a file or a folder and everything below it
 * (the folders above it too), `-/<path>` removes it from the disk. `cm` downloads and deletes as it configures, so no
 * `cm update` follows. One rule `cm` refuses (a path not found, something already loaded or not loaded) fails the
 * whole command and nothing changes. `--silent` leaves out the line it would print for every file.
 */
export function partialConfigureArgs(rules: readonly PartialRule[]): string[] {
  return ['partial', 'configure', ...rules.map(({ path, load }) => `${load ? '+' : '-'}/${path}`), '--silent'];
}
