import { describe, expect, it } from 'vitest';
import { fitPath, fittedPathWidth, positionsInTrimmed, trimFolderToFit, trimMiddleToFit, trimStartToFit, trimToFit } from './trimToFit';

const measure = (text: string): number => Array.from(text).length;

describe('trimToFit', () => {
  it('keeps text that fits', () => {
    expect(trimToFit('src/app/', 8, measure)).toBe('src/app/');
  });

  it('cuts the end and adds an ellipsis', () => {
    expect(trimToFit('src/app/main/', 6, measure)).toBe('src/a…');
  });

  it('returns nothing when not even the ellipsis fits', () => {
    expect(trimToFit('src/', 0, measure)).toBe('');
  });

  it('never splits a surrogate pair', () => {
    expect(trimToFit('a😀bcd', 3, measure)).toBe('a😀…');
  });
});

describe('trimStartToFit', () => {
  it('keeps text that fits', () => {
    expect(trimStartToFit('model/', 6, measure)).toBe('model/');
  });

  it('cuts the start and keeps the end after an ellipsis', () => {
    expect(trimStartToFit('heart_model/', 7, measure)).toBe('…model/');
  });

  it('returns nothing when not even the ellipsis fits', () => {
    expect(trimStartToFit('model/', 0, measure)).toBe('');
  });
});

describe('trimMiddleToFit', () => {
  it('keeps text that fits', () => {
    expect(trimMiddleToFit('cm status', 9, measure)).toBe('cm status');
  });

  it('cuts the middle, keeping both ends', () => {
    expect(trimMiddleToFit('cm update /work/game', 9, measure)).toBe('cm u…game');
    expect(trimMiddleToFit('cm update /work/game', 10, measure)).toBe('cm up…game');
  });

  it('returns nothing when not even the ellipsis fits', () => {
    expect(trimMiddleToFit('cm status', 0, measure)).toBe('');
    expect(trimMiddleToFit('cm status', 1, measure)).toBe('…');
  });
});

describe('trimFolderToFit', () => {
  const branchParent = '/main/child-br-cr-sample/empty-branch2/child_1/';

  it('keeps a folder that fits', () => {
    expect(trimFolderToFit(branchParent, 100, measure)).toBe(branchParent);
  });

  it('drops middle segments, keeping the first and as many of the last as fit', () => {
    expect(trimFolderToFit(branchParent, 30, measure)).toBe('/main/…/empty-branch2/child_1/');
    expect(trimFolderToFit(branchParent, 17, measure)).toBe('/main/…/child_1/');
    expect(trimFolderToFit(branchParent, 10, measure)).toBe('/main/…/');
  });

  it('fills the room left by a dropped folder with its end, next to the ellipsis, rather than leaving it empty', () => {
    expect(trimFolderToFit('01plastic/nunit/nunitclient/helpers/', 30, measure)).toBe('01plastic/…unitclient/helpers/');
    expect(trimFolderToFit(branchParent, 20, measure)).toBe('/main/…nch2/child_1/');
  });

  it('drops a folder whole when too little of its end would show', () => {
    expect(trimFolderToFit(branchParent, 19, measure)).toBe('/main/…/child_1/');
  });

  it('keeps whole folders when the cut lands on a slash', () => {
    expect(trimFolderToFit(branchParent, 16, measure)).toBe('/main/…/child_1/');
  });

  it('falls back to whole folders when the parts fit but joined they are wider', () => {
    const joinCosts = (text: string): number => Array.from(text).length + (text.includes('/…') ? 1 : 0);
    expect(trimFolderToFit(branchParent, 20, joinCosts)).toBe('/main/…/child_1/');
  });

  it('works on relative paths', () => {
    expect(trimFolderToFit('Assets/Scripts/Gameplay/', 20, measure)).toBe('Assets/…/Gameplay/');
  });

  it('cuts the only folder after the first in its middle rather than dropping it', () => {
    const folder = '3DModels/heart_-_animated_anatomical_3d_model/';
    expect(trimFolderToFit(folder, 30, measure)).toBe('3DModels/heart_-_an…_3d_model/');
  });

  it('cuts the last folder from its start, after the dropped ones, keeping one ellipsis', () => {
    expect(trimFolderToFit('Assets/Art/Models/heart_-_animated_model/', 25, measure)).toBe('Assets/…-_animated_model/');
  });

  it('never drops folders without an ellipsis, even where the last folder would fit right after the first', () => {
    expect(trimFolderToFit('Assets/Art/heart_model/', 19, measure)).toBe('Assets/…eart_model/');
  });

  it('drops the last folder when too little of it would be left', () => {
    expect(trimFolderToFit('3DModels/heart_-_animated/', 14, measure)).toBe('3DModels/…/');
  });

  it('leaves only an ellipsis when not even the first segment fits', () => {
    expect(trimFolderToFit(branchParent, 6, measure)).toBe('…/');
    expect(trimFolderToFit('/main/', 4, measure)).toBe('…/');
    expect(trimFolderToFit(branchParent, 1, measure)).toBe('');
  });
});

describe('positionsInTrimmed', () => {
  it('keeps positions of text shown whole', () => {
    expect(positionsInTrimmed('src/app/', 'src/app/', [0, 4])).toEqual([0, 4]);
  });

  it('moves positions after a cut in the middle and drops the cut ones', () => {
    // '/main/' + '…' + '/child_1/' out of '/main/child-br/empty/child_1/'.
    expect(positionsInTrimmed('/main/child-br/empty/child_1/', '/main/…/child_1/', [1, 6, 21])).toEqual([1, 8]);
  });

  it('moves positions after a folder cut in its middle', () => {
    // '3DModels/heart_-_an' + '…' + '_3d_model/' out of '3DModels/heart_-_animated_anatomical_3d_model/'.
    expect(positionsInTrimmed('3DModels/heart_-_animated_anatomical_3d_model/', '3DModels/heart_-_an…_3d_model/', [9, 20, 36])).toEqual([9, 20]);
  });

  it('moves positions after a last folder cut from its start', () => {
    expect(positionsInTrimmed('Assets/Art/Models/heart_-_animated_model/', 'Assets/…-_animated_model/', [0, 18, 24])).toEqual([0, 8]);
  });

  it('drops positions cut from the end', () => {
    expect(positionsInTrimmed('src/app/main/', 'src/a…', [0, 4, 6])).toEqual([0, 4]);
  });
});

describe('fitPath', () => {
  const fit = (folder: string, name: string, width: number) => {
    const { folder: shownFolder, name: shownName } = fitPath(folder, name, width, measure);
    return shownFolder + shownName;
  };

  it('keeps a path that fits', () => {
    expect(fit('/main/', 'login', 11)).toBe('/main/login');
  });

  it('drops whole folders from the middle first', () => {
    expect(fit('/main/task/sub/', 'login', 17)).toBe('/main/…/sub/login');
  });

  it('cuts the last folder before dropping it, so rows that differ there stay apart', () => {
    expect(fit('3DModels/heart_-_animated_anatomical_3d_model/', 'scene.gltf', 40)).toBe('3DModels/heart_-_an…_3d_model/scene.gltf');
  });

  it('then keeps …/ before the whole name', () => {
    expect(fit('/main/', 'bulk-40', 9)).toBe('…/bulk-40');
  });

  it('cuts a name too long from its middle, still after …/, so the path never reads as top-level', () => {
    expect(fit('/main/', 'ghost-mode-fix', 11)).toBe('…/ghos…-fix');
  });

  it('gives the name all the room when …/ would leave it too little', () => {
    expect(fit('/main/', 'ghost-mode-fix', 6)).toBe('gho…ix');
  });

  it('cuts a top-level name from its middle', () => {
    expect(fit('/', 'main', 3)).toBe('m…n');
    expect(fit('', 'Assets.meta', 7)).toBe('Ass…eta');
  });
});

describe('fittedPathWidth', () => {
  const folder = '/main/child-br-cr-sample/empty-branch2/child_1/';

  it('is the whole path, with a pixel to spare', () => {
    expect(fittedPathWidth(folder, 'subtask', measure)).toEqual({ width: 55, nameWidth: 8 });
    expect(fittedPathWidth('/', 'main', measure, 40)).toEqual({ width: 6, nameWidth: 5 });
  });

  it('is what is left of a path fitted to its maximum, not the maximum', () => {
    expect(fittedPathWidth(folder, 'subtask', measure, 40)).toEqual({ width: 38, nameWidth: 8 });
  });

  it('fits the path the same way again at that width', () => {
    const { width } = fittedPathWidth(folder, 'subtask', measure, 40);
    expect(fitPath(folder, 'subtask', width - 1, measure)).toEqual(fitPath(folder, 'subtask', 39, measure));
  });
});
