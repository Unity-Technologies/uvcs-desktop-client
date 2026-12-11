import { describe, expect, it } from 'vitest';
import { readPartialUpdateProgress } from './progress/partialUpdateProgress';
import { partialConfigureCommand } from './partialWorkspace';

describe('partialConfigureCommand', () => {
  it('loads or unloads each path from the root, printing its progress', () => {
    const rules = [{ path: 'Assets/Tex', load: true }, { path: 'Docs ñ', load: false }, { path: 'read me.txt', load: true }];

    expect(partialConfigureCommand(rules)).toEqual({
      args: ['partial', 'configure', '+/Assets/Tex', '-/Docs ñ', '+/read me.txt'],
      readProgress: readPartialUpdateProgress,
    });
  });
});
