import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeApi } from '../../testing/fakeWindow';
import { useSession } from '../workspace/sessionStore';
import { pageDownloadsScope, placeDownloadsScope } from './downloadsScopes';
import { NO_KEPT_VIEWS } from './keptViews';
import { navigation, useNavigation } from './navigationStore';
import type { Page } from './pages';
import { releaseDownloadsOfClosedPages } from './releaseDownloadsOfClosedPages';

const diff = (changesetId: number): Page => ({ kind: 'diff', title: `Changeset ${changesetId}`, target: { kind: 'changeset', changesetId } });

let stop = (): void => undefined;

beforeEach(() => {
  fakeApi.answer('downloads.release', async () => undefined);
  useSession.getState().openWorkspace('/wk');
  stop = releaseDownloadsOfClosedPages();
});

afterEach(() => {
  stop();
  useNavigation.setState({ view: 'changes', pages: [], kept: NO_KEPT_VIEWS, merge: null });
  useSession.setState({ place: null, workspacePath: null, placeVisit: null });
});

const released = () => fakeApi.argsOf('downloads.release').map(([scope]) => scope);

describe('releaseDownloadsOfClosedPages', () => {
  it("releases a page's downloads as it closes, never while another page covers it", () => {
    const [first, second] = [diff(1), diff(2)];
    navigation.openPage(first);
    navigation.openPage(second);
    expect(released()).toEqual([]);

    navigation.goBack();
    navigation.goBack();

    expect(released()).toEqual([pageDownloadsScope(second), pageDownloadsScope(first)]);
  });

  it('keeps the downloads of a page its view keeps while another view shows, and releases them once it closes there', () => {
    const page = diff(1);
    navigation.openPage(page);
    navigation.returnToView('branches');
    expect(released()).toEqual([]);

    navigation.returnToView('changes');
    navigation.goBack();

    expect(released()).toEqual([pageDownloadsScope(page)]);
  });

  it('keeps a review’s downloads as it moves between its tabs', () => {
    navigation.openPage({ kind: 'codeReview', reviewId: 41, tab: 'conversation' });
    navigation.replacePage({ kind: 'codeReview', reviewId: 41, tab: 'changes' });
    navigation.openPage({ kind: 'codeReview', reviewId: 41, tab: 'conversation', focusThread: 7 });

    expect(released()).toEqual([]);
  });

  it('keeps the downloads of a merge set aside while another view shows', () => {
    navigation.openPage({ kind: 'merge', request: { kind: 'merge', sourceSpec: 'br:/main/task' } });
    navigation.returnToView('branches');

    expect(released()).toEqual([]);
  });

  it("releases the place's downloads and every page the views kept when the window opens another place", () => {
    const visit = useSession.getState().placeVisit!;
    const kept = diff(1);
    navigation.openPage(kept);
    navigation.returnToView('branches');

    useSession.getState().openWorkspace('/other');

    expect(released().sort()).toEqual([placeDownloadsScope(visit), pageDownloadsScope(kept)].sort());
  });

  it('keeps the place’s downloads when the window opens the workspace it already shows (start-up, recents, the switcher)', () => {
    useSession.getState().openWorkspace('/wk');

    expect(released()).toEqual([]);
  });

  it('releases the place’s downloads once the window went home, even back to the same workspace', () => {
    const visit = useSession.getState().placeVisit!;
    useSession.getState().goHome();
    useSession.getState().openWorkspace('/wk');

    expect(released()).toEqual([placeDownloadsScope(visit)]);
  });
});
