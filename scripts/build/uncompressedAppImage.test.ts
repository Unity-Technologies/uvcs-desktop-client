import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Arch } from 'app-builder-lib';
import { describe, expect, it } from 'vitest';
import {
  COMPRESSING_MKSQUASHFS,
  STAGED_TOOLS_FOLDER,
  mksquashfsScript,
  stageUncompressedTools,
  useUncompressedAppImage,
} from './uncompressedAppImage';

const BUILDER_CONFIG = readFileSync(join(__dirname, '..', '..', 'electron-builder.yml'), 'utf8').replaceAll('\r\n', '\n');

/** A folder laid out as electron-builder's FUSE2 AppImage tools, with each file holding its own name. */
function fakeTools(): { mksquashfs: string; runtime: string } {
  const toolsDir = mkdtempSync(join(tmpdir(), 'appimage-tools-'));
  for (const file of [join('linux-x64', 'mksquashfs'), join('linux-x64', 'desktop-file-validate'), join('lib', 'x64', 'libXss.so.1'), 'runtime-x64']) {
    mkdirSync(join(toolsDir, file, '..'), { recursive: true });
    writeFileSync(join(toolsDir, file), file);
  }
  return { mksquashfs: join(toolsDir, 'linux-x64', 'mksquashfs'), runtime: join(toolsDir, 'runtime-x64') };
}

describe('the uncompressed Linux AppImage', () => {
  // The AppImage starts about a second sooner with nothing to decompress (uncompressedAppImage.ts).
  it('runs electron-builder\'s mksquashfs with every part of the image left uncompressed', () => {
    expect(mksquashfsScript()).toBe(
      `#!/bin/sh\nexec "$(dirname "$0")/${COMPRESSING_MKSQUASHFS}" "$@" -noI -noD -noF -noX\n`,
    );
  });

  it('stages electron-builder\'s tools as they are laid out, with the script in place of mksquashfs', () => {
    const stageDir = join(mkdtempSync(join(tmpdir(), 'appimage-stage-')), STAGED_TOOLS_FOLDER);
    stageUncompressedTools(fakeTools(), stageDir);

    expect(readdirSync(join(stageDir, 'linux-x64')).sort()).toEqual(['desktop-file-validate', COMPRESSING_MKSQUASHFS, 'mksquashfs'].sort());
    expect(readFileSync(join(stageDir, 'linux-x64', 'mksquashfs'), 'utf8')).toBe(mksquashfsScript());
    expect(readFileSync(join(stageDir, 'linux-x64', COMPRESSING_MKSQUASHFS), 'utf8')).toBe(join('linux-x64', 'mksquashfs'));
    expect(readFileSync(join(stageDir, 'runtime-x64'), 'utf8')).toBe('runtime-x64');
    expect(readFileSync(join(stageDir, 'lib', 'x64', 'libXss.so.1'), 'utf8')).toBe(join('lib', 'x64', 'libXss.so.1'));
  });

  it('stages again over an earlier build\'s tools', () => {
    const stageDir = join(mkdtempSync(join(tmpdir(), 'appimage-stage-')), STAGED_TOOLS_FOLDER);
    stageUncompressedTools(fakeTools(), stageDir);
    stageUncompressedTools(fakeTools(), stageDir);

    expect(readFileSync(join(stageDir, 'linux-x64', COMPRESSING_MKSQUASHFS), 'utf8')).toBe(join('linux-x64', 'mksquashfs'));
  });

  it('leaves the macOS and Windows builds as they are', async () => {
    const env: NodeJS.ProcessEnv = {};
    await useUncompressedAppImage('darwin', Arch.x64, 'dist', env);
    await useUncompressedAppImage('win32', Arch.x64, 'dist', env);
    expect(env).toEqual({});
  });

  it('stages once for every architecture of a run', async () => {
    const stagedTools = join('dist', STAGED_TOOLS_FOLDER);
    const env: NodeJS.ProcessEnv = { APPIMAGE_TOOLS_PATH: stagedTools };
    await useUncompressedAppImage('linux', Arch.arm64, 'dist', env);
    expect(env).toEqual({ APPIMAGE_TOOLS_PATH: stagedTools });
  });

  it('runs after every build packs', () => {
    expect(BUILDER_CONFIG).toMatch(/^afterPack: \.\/scripts\/build\/uncompressedAppImage\.ts$/m);
  });

  // The hook stages electron-builder's FUSE2 tools ("0.0.0"); `toolsets.appimage` would switch to the static runtime's
  // tools, laid out otherwise, and a `compression` would read as if it chose the AppImage's (the hook overrides it).
  it('builds with electron-builder\'s default AppImage tools and compression', () => {
    expect(BUILDER_CONFIG).not.toMatch(/^\s*toolsets:/m);
    expect(BUILDER_CONFIG).not.toMatch(/^\s*compression:/m);
    expect(BUILDER_CONFIG).toMatch(/^linux:\n(?: {2}.*\n)*? {2}target: AppImage$/m);
  });
});
