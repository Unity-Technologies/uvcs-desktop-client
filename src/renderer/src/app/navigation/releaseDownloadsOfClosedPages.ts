import { api } from '../../api/client';
import { useSession } from '../workspace/sessionStore';
import { endedScopes, openDownloadsScopes } from './downloadsScopes';
import { useNavigation } from './navigationStore';

/**
 * Tells the main process each scope of downloads the window no longer has (`downloads.release`): a page closed, and
 * every page under it, wherever the window kept it; Changes of the workspace it left. Watches the stores, never a
 * component: a view kept hidden runs its effects' clean-ups while its pages stay open (`KeptView`), and StrictMode
 * runs them on a page that stays. A closed window needs nothing: the main process releases what it held. Returns the
 * unsubscribe.
 */
export function releaseDownloadsOfClosedPages(): () => void {
  let open = openNow();
  const changed = (): void => {
    const now = openNow();
    for (const scope of endedScopes(open, now)) void api.downloads.release(scope);
    open = now;
  };
  const unsubscribeNavigation = useNavigation.subscribe(changed);
  const unsubscribeSession = useSession.subscribe(changed);
  return () => {
    unsubscribeNavigation();
    unsubscribeSession();
  };
}

function openNow(): Set<string> {
  return openDownloadsScopes(useNavigation.getState(), useSession.getState().placeVisit ?? null);
}
