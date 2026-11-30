import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeApi } from '../../testing/fakeWindow';
import { useSession } from '../workspace/sessionStore';
import { changesDownloadsScope, pageDownloadsScope } from './downloadsScopes';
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
  useSession.setState({ place: null, workspacePath: null });
});

const released = () => fakeApi.argsOf('downloads.release').map(([scope]) => scope);

describe('releaseDownloadsOfClosedPages', () => {
  it("releases a page's downloads as it closes, never while another page covers it", () => {
    navigation.openPage(diff(1));
    navigation.openPage(diff(2));
    expect(released()).toEqual([]);

    navigation.goBack();
    navigation.goBack();

    expect(released()).toEqual([pageDownloadsScope(diff(2)), pageDownloadsScope(diff(1))]);
  });

  it('keeps the downloads of a page its view keeps while another view shows, and releases them once it closes there', () => {
    navigation.openPage(diff(1));
    navigation.returnToView('branches');
    expect(released()).toEqual([]);

    navigation.returnToView('changes');
    navigation.goBack();

    expect(released()).toEqual([pageDownloadsScope(diff(1))]);
  });

  it('keeps a review’s downloads as it moves between its tabs', () => {
    navigation.openPage({ kind: 'codeReview', reviewId: 41, tab: 'conversation' });
    navigation.replacePage({ kind: 'codeReview', reviewId: 41, tab: 'changes' });

    expect(released()).toEqual([]);
  });

  it("releases Changes' downloads when the window leaves its workspace", () => {
    useSession.getState().openWorkspace('/other');

    expect(released()).toEqual([changesDownloadsScope('/wk')]);
  });
});
