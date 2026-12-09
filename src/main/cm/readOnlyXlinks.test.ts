import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readReadOnlyXlink, xlinkFoldersArgs } from './readOnlyXlinks';
import { formatOutput, recordsIn } from './testing/cmOutput';

describe('xlinkFoldersArgs', () => {
  it('lists the folder of each xlink once, the root for an xlink at the top', () => {
    const workspace = join('wk', 'game');
    expect(xlinkFoldersArgs(workspace, ['Packages/Shaders', 'Packages/Water', 'Packages/Engine/Fonts', 'Tools'])).toEqual([
      'ls',
      join(workspace, 'Packages'),
      join(workspace, 'Packages', 'Engine'),
      workspace,
      '--format={wkpath}\u001f{name}\u001e',
    ]);
  });
});

describe('readReadOnlyXlink', () => {
  it('keeps the read-only xlinks of each folder listed, as cm lists them on Windows', () => {
    // `cm ls Packages Packages\Engine --format=…` in the xlink-conflicts sandbox: each folder, then its children.
    const output = formatOutput(
      ['Packages', '.'],
      ['Packages\\Engine', 'Engine -> wxlink -> / 3@xlink-conflicts-engine@local'],
      ['Packages\\Shaders', 'Shaders -> xlink -> / 3@xlink-conflicts-shaders@local'],
      ['Packages\\Water', 'Water -> xlink -> /Water 1@xlink-conflicts-shaders@local'],
      ['Packages\\Engine', '.'],
      ['Packages\\Engine\\Fonts', 'Fonts -> xlink -> / 3@xlink-conflicts-fonts@local'],
      ['Packages\\Engine\\Runtime', 'Runtime'],
    );

    expect(recordsIn(output, readReadOnlyXlink)).toEqual(['Packages/Shaders', 'Packages/Water', 'Packages/Engine/Fonts']);
  });

  it('reads a decomposed name (macOS) composed, and a relative xlink to another server', () => {
    const output = formatOutput(['Señal', 'Señal -> xlink -> / 17@art@ [relative] acme@cloud']);

    expect(recordsIn(output, readReadOnlyXlink)).toEqual(['Señal']);
  });
});
