import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { FindInFilesRequest } from '@shared/domain/findInFiles';
import type { Place } from '@shared/domain/place';
import { api } from '../../api/client';
import { useUvcsEvent } from '../../api/useUvcsEvent';
import { nextFindInFilesSearch, type FindInFilesSearch } from './findInFilesSearch';

export interface FindInFiles {
  search: FindInFilesSearch;
  /** Searches the diff's files, stopping the search before it. */
  find: (request: FindInFilesRequest) => void;
  /** Stops the search running; what it found stays. */
  stop: () => void;
  /** Stops it and forgets what it found. */
  clear: () => void;
}

/**
 * A search of a diff's files (`findInFiles.find`), run only when asked (each costs the server the versions not read
 * yet), its matches shown as they come (`filesFound`). Leaving the diff stops it: what it was downloading stays in the
 * session's downloads, for the next search.
 */
export function useFindInFiles(place: Place): FindInFiles {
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
      dispatch({ kind: 'started', searchId, query: request.query });
      api.findInFiles
        .find(place, request, searchId)
        .then(
          (outcome) => dispatch({ kind: 'ended', searchId, outcome }),
          (error: unknown) => dispatch({ kind: 'failed', searchId, message: error instanceof Error ? error.message : String(error) }),
        )
        .finally(() => {
          if (running.current === searchId) running.current = null;
        });
    },
    [place, stop],
  );

  const clear = useCallback(() => {
    stop();
    dispatch({ kind: 'cleared' });
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { search, find, stop, clear };
}
