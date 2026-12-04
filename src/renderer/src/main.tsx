// First: when the page's own code started (the start-up record's `codeStarted`).
import { markPageStartup } from './app/startup/pageStartupMarks';
import { StrictMode } from 'react';
import type { FirstScreen } from '@shared/domain/startup';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { preloadCommentEditor } from './components/commentEditor/CommentField';
import { AppErrorBoundary } from './app/errors/AppErrorBoundary';
import { reportUnexpectedErrors } from './app/errors/reportUnexpectedErrors';
import { guardUnloading } from './app/navigation/leaveGuard';
import { reportShownView } from './app/navigation/reportShownView';
import { releaseDownloadsOfClosedPages } from './app/navigation/releaseDownloadsOfClosedPages';
import { isSettingUpCm, useCmRuntimeStore } from './app/cmSetup/cmRuntimeStore';
import { prefetchStartupQueries } from './app/startup/prefetchStartupQueries';
import { firstScreenOf, isTimedByItsData } from './app/startup/pageStartupReport';
import { reportPageStartupOnceShown } from './app/startup/reportPageStartup';
import { openPageWindowFromAddress } from './app/pageWindow/openPageWindowFromAddress';
import { openPlaceFromAddress } from './app/workspace/openPlaceFromAddress';
import { useSession } from './app/workspace/sessionStore';
import { bringStoredWindowSettings } from './app/settings/windowKeptSettings';
import { exposePageZoom } from './app/shell/exposePageZoom';
import { markReadsInFlight } from './app/markReadsInFlight';
import { queryClient } from './app/queryClient';
import { trackPointerReturnFocus } from './lib/inputModality';
import { WINDOW_CHROME } from './lib/platform';
import './styles/global.css';

// First, so an error of the steps below is told too.
reportUnexpectedErrors();

// Warm up the syntax highlighter in the background so the first diff renders without a delay.
setTimeout(() => {
  void import('@pierre/diffs').then(({ preloadHighlighter }) => preloadHighlighter({ themes: ['pierre-light', 'pierre-dark'], langs: [] }));
}, 1500);

// And the comment editor's code (CodeMirror), so the first comment field shows it at once, not its plain stand-in.
setTimeout(preloadCommentEditor, 2500);

document.documentElement.dataset.chrome = WINDOW_CHROME;
// Before `openPlaceFromAddress`, which drops the address's query, the zoom the window opened at with it.
exposePageZoom();
markReadsInFlight(queryClient);
guardUnloading();
trackPointerReturnFocus();
// What this window's storage kept before the app's settings held it (the Branch Explorer's rules, moved branches and
// colors, which its store put aside as the imports above read it; the sync remotes; the home projects), handed over
// once, or at the next start when the settings can't take it now.
void bringStoredWindowSettings();
// What a page downloaded (Find in files, a model's textures) goes as it closes.
releaseDownloadsOfClosedPages();
const firstScreen = openFirstScreen();

const root = createRoot(document.getElementById('root')!);
// Synchronously: the window shows on the page's first frame (`ready-to-show`), which otherwise can come before React's
// first commit and show the background alone (ARCHITECTURE.md "Start-up").
flushSync(() =>
  root.render(
    <StrictMode>
      {/* The last resort, for an error outside the app's own boundary (a dialog's, a toast's). */}
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>,
  ),
);
markPageStartup('firstRender');
// Every window reports, as only the main process knows which opened at launch: it keeps the first report of those, and
// ignores the rest.
if (firstScreen) reportPageStartupOnceShown(firstScreen.shown, firstScreen.read);

/**
 * Opens the place the window's address names and asks for its first screen's data, before the first render; null for
 * a page window, which shows one page of its workspace: no view to report, nor a first screen to read ahead.
 */
function openFirstScreen(): { shown: FirstScreen; read: Promise<void> | null } | null {
  if (openPageWindowFromAddress()) return null;
  openPlaceFromAddress();
  reportShownView();
  // While the app's own `cm` is set up, nothing can read the first screen: its views ask once they show.
  const settingUpCm = isSettingUpCm(useCmRuntimeStore.getState().status);
  const read = settingUpCm ? null : prefetchStartupQueries();
  const shown = firstScreenOf({ settingUpCm, place: useSession.getState().place });
  return { shown, read: isTimedByItsData(shown) ? read : null };
}
