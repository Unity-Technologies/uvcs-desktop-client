// What the main process and the matching worker (`matchWorker`, `WorkerLineMatcher`) tell each other.

import type { LineMatch } from '@shared/domain/findInFiles';
import { lineMatches } from './lineMatches';
import type { MatchRequest } from './lineMatcher';

/** A file to match, numbered so its answer is told apart from one the worker sent before it was stopped. */
export interface MatchMessage extends MatchRequest {
  id: number;
}

export interface MatchAnswer {
  id: number;
  lines: LineMatch[];
  capped: boolean;
}

/** The worker's answer to a file: its lines, as `lineMatches` finds them. */
export function answerMatch({ id, versions, query, options, maxLines }: MatchMessage): MatchAnswer {
  return { id, ...lineMatches(versions, query, options, maxLines) };
}
