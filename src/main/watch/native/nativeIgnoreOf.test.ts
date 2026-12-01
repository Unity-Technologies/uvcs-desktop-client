import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isIgnored, parseIgnoreRules } from '../ignoreRules';
import { nativeIgnoreOf } from './nativeIgnoreOf';

const root = join('/', 'work', 'game');

/** Whether the native watch leaves out a root-relative path written with `separator`, as its expressions match it. */
function leftOut(ignoreConf: string, path: string, separator: '/' | '\\'): boolean {
  const ignore = nativeIgnoreOf(parseIgnoreRules(ignoreConf), root);
  const native = path.split('/').join(separator);
  const absolute = join(root, ...path.split('/'));
  const underFolder = ignore.paths.some((folder) => absolute === folder || absolute.startsWith(folder + sep));
  return underFolder || ignore.globs.some((glob) => new RegExp(glob).test(native));
}

describe('nativeIgnoreOf', () => {
  it('leaves out rooted folders by their absolute path', () => {
    expect(nativeIgnoreOf(parseIgnoreRules('/Build/Output\n'), root).paths).toEqual([join(root, 'Build', 'Output')]);
  });

  it('leaves out exactly what isIgnored ignores, with either separator', () => {
    const ignoreConf = 'Library\nobj\n/Build/Output\nnode.modules\n';
    const paths = [
      'Library',
      'Library/ShaderCache/a.bin',
      'Packages/Library/x.cs',
      'src/obj/Debug/app.dll',
      'Build/Output/game.exe',
      'Build/Outputs/game.exe',
      'LibraryX/a.cs',
      'src/MyLibrary/a.cs',
      'library/a.cs',
      'src/objects/a.cs',
      'nodeXmodules/a.js',
      'node.modules/a.js',
      'Assets/a.cs',
    ];
    for (const separator of ['/', '\\'] as const) {
      for (const path of paths) {
        expect({ path, separator, leftOut: leftOut(ignoreConf, path, separator) }).toEqual({ path, separator, leftOut: isIgnored(path, parseIgnoreRules(ignoreConf)) });
      }
    }
  });

  it('leaves out nothing without rules', () => {
    expect(nativeIgnoreOf(parseIgnoreRules(''), root)).toEqual({ paths: [], globs: [] });
  });
});
