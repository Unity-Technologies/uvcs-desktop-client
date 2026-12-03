import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { firstScreenOf, pageStartupReport } from './pageStartupReport';

describe('firstScreenOf', () => {
  it("names the screen the window starts on: the setup screen while the app's own cm is set up, else its place's", () => {
    expect(firstScreenOf({ settingUpCm: true, place: workspacePlace('/wk') })).toBe('cmSetup');
    expect(firstScreenOf({ settingUpCm: false, place: workspacePlace('/wk') })).toBe('workspace');
    expect(firstScreenOf({ settingUpCm: false, place: repositoryPlace('game@local') })).toBe('repository');
    expect(firstScreenOf({ settingUpCm: false, place: null })).toBe('home');
  });
});

describe('pageStartupReport', () => {
  it("takes the page's own marks, when its scripts ran and its first paints, all in the page's time", () => {
    expect(
      pageStartupReport({
        timeOrigin: 1_780_000_000_300,
        firstScreen: 'workspace',
        marks: { firstRender: 140, themeApplied: 141, firstScreenRead: 200, firstScreenPainted: 212 },
        navigation: { domContentLoadedEventEnd: 130 },
        paints: [
          { name: 'first-paint', startTime: 150 },
          { name: 'first-contentful-paint', startTime: 151 },
        ],
      }),
    ).toEqual({
      timeOrigin: 1_780_000_000_300,
      firstScreen: 'workspace',
      steps: { scriptsRun: 130, firstRender: 140, themeApplied: 141, firstPaint: 150, firstContentfulPaint: 151, firstScreenRead: 200, firstScreenPainted: 212 },
    });
  });

  it('leaves out what the page never reached: no navigation entry, scripts still running, no paint yet', () => {
    expect(pageStartupReport({ timeOrigin: 1, firstScreen: 'cmSetup', marks: { firstRender: 40 }, navigation: { domContentLoadedEventEnd: 0 }, paints: [] }).steps).toEqual({ firstRender: 40 });
    expect(pageStartupReport({ timeOrigin: 1, firstScreen: 'cmSetup', marks: {}, navigation: undefined, paints: [] }).steps).toEqual({});
  });
});
