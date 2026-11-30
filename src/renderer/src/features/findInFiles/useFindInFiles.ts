import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { FindInFilesRequest } from '@shared/domain/findInFiles';
import type { Place } from '@shared/domain/place';
import { api } from '../../api/client';
import { useUvcsEvent } from '../../api/useUvcsEvent';
import { nextFindInFilesSearch, type FindInFilesSearch } from './findInFilesSearch';

export interface FindInFiles {
  search: FindInFilesSearch;
  /** Searches the files the request names (a diff's, the pending changes'), stopping the search before it. */
  find: (request: FindInFilesRequest) => void;
  /** Stops the search running; what it found stays. */
  stop: () => void;
  /** Stops the search running and drops what it found: the text searched for was emptied. */
  clear: () => void;
}

/**
 * A search of a diff's files or the pending changes (`findInFiles.find`), its matches shown as they come
 * (`filesFound`). A new search stops the one before, whose downloads still land in what the page, or the place's views
 * (this visit), keep (`scope`), where the new one reads them. Leaving them stops it.
 */
export function useFindInFiles(place: Place, scope: string): FindInFiles {
  const [search, dispatch] = useReducer(nextFindInFilesSearch, { kind: 'idle' });
  const running = useRef<string | null>(null);

  useUvcsEvent('filesFound', ({ searchId, found, progress }) => dispatch({ kind: 'found', searchId, found, progress }));

  const stop = useCallback(() => {
    if (running.current !== null) void api.findInFiles.stop(running.current);
    running.current = null;
  }, []);

  const find = useCallback(
    (request: FindInFilesRequest) => {
      stop();
      // Unique across windows: the main process tells searches apart by it, whichever window asked.
      const searchId = crypto.randomUUID();
      running.current = searchId;
      dispatch({ kind: 'started', searchId, text: { query: request.query, options: request.options } });
      api.findInFiles
        .find(place, request, searchId, scope)
        .then(
          (outcome) => dispatch({ kind: 'ended', searchId, outcome }),
          (error: unknown) => dispatch({ kind: 'failed', searchId, message: error instanceof Error ? error.message : String(error) }),
        )
        .finally(() => {
          if (running.current === searchId) running.current = null;
        });
    },
    [place, scope, stop],
  );

  const clear = useCallback(() => {
    stop();
    dispatch({ kind: 'cleared' });
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { search, find, stop, clear };
}
