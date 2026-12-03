import type { DirectoryConflict } from '@shared/domain/merge';
import { conflictSideText } from './conflictSideText';

/** What a directory conflict's row says it is: its title, then what the incoming side did (`conflictSideText`). */
export function directoryConflictLabel(conflict: DirectoryConflict): string {
  return `${conflict.title}: ${conflictSideText(conflict.source).text}`;
}
