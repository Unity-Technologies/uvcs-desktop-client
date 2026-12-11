import type { PartialRule } from '@shared/domain/workspace';
import { readPartialUpdateProgress } from './progress/partialUpdateProgress';
import type { ProgressingCommand } from './updateArgs';

/**
 * Changes what a partial workspace has loaded (run in it): `+/<path>` loads a file or a folder and everything below it
 * (the folders above it too), `-/<path>` removes it from the disk. `cm` downloads and deletes as it configures, so no
 * `cm update` follows. One rule `cm` refuses (a path not found, something already loaded or not loaded) fails the
 * whole command and nothing changes. It prints the same line every second as `cm partial update`
 * (`readPartialUpdateProgress`), which `--silent` would leave out.
 */
export function partialConfigureCommand(rules: readonly PartialRule[]): ProgressingCommand {
  return { args: ['partial', 'configure', ...rules.map(({ path, load }) => `${load ? '+' : '-'}/${path}`)], readProgress: readPartialUpdateProgress };
}
