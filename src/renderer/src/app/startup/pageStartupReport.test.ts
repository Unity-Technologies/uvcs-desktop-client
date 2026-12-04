import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { firstScreenOf, isTimedByItsData, pageStartupReport } from './pageStartupReport';

describe('firstScreenOf', () => {
  it("names the screen the window starts on: the setup screen while the app's own cm is set up, else its place's", () => {
    expect(firstScreenOf({ settingUpCm: true, place: workspacePlace('/wk') })).toBe('cmSetup');
    expect(firstScreenOf({ settingUpCm: false, place: workspacePlace('/wk') })).toBe('workspace');
    expect(firstScreenOf({ settingUpCm: false, place: repositoryPlace('game@local') })).toBe('repository');
    expect(firstScreenOf({ settingUpCm: false, place: null })).toBe('home');
  });
});

describe('isTimedByItsData', () => {
  it("times the workspace and the home screen by their data, and the setup screen and a repository's window by their first paint", () => {
    // What a repository's window reads first isn't its own data (prefetchStartupQueries reads the home screen's lists).
    expect([isTimedByItsData('workspace'), isTimedByItsData('home'), isTimedByItsData('repository'), isTimedByItsData('cmSetup')]).toEqual([true, true, false, false]);
  });
});

describe('pageStartupReport', () => {
  it("takes the page's own marks and its first paints, all in the page's time", () => {
    expect(
      pageStartupReport({
        timeOrigin: 1_780_000_000_300,
        firstScreen: 'workspace',
        marks: { codeStarted: 110, firstRender: 140, firstScreenRead: 200, firstScreenPainted: 212 },
        paints: [
          { name: 'first-paint', startTime: 150 },
          { name: 'first-contentful-paint', startTime: 151 },
        ],
      }),
    ).toEqual({
      timeOrigin: 1_780_000_000_300,
      firstScreen: 'workspace',
      steps: { codeStarted: 110, firstRender: 140, firstPaint: 150, firstContentfulPaint: 151, firstScreenRead: 200, firstScreenPainted: 212 },
    });
  });

  it('leaves out a paint the page has not made yet', () => {
    expect(pageStartupReport({ timeOrigin: 1, firstScreen: 'cmSetup', marks: { codeStarted: 30, firstRender: 40 }, paints: [] }).steps).toEqual({ codeStarted: 30, firstRender: 40 });
  });
});
