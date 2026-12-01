import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nativeResourcesToSign, signNativeResources } from './signNativeResources';

const ROOT = join(__dirname, '..', '..');

/** An unpacked app folder holding `files`, by their paths inside it. */
function appFolderWith(files: string[]): string {
  const appOutDir = mkdtempSync(join(tmpdir(), 'win-unpacked-'));
  for (const file of files) {
    mkdirSync(join(appOutDir, file, '..'), { recursive: true });
    writeFileSync(join(appOutDir, file), '');
  }
  return appOutDir;
}

/** A packager that signs what it's asked to, as electron-builder's `signIf` does, or refuses it. */
function packagerThatSigns(answer: boolean): { signIf(file: string): Promise<boolean>; signed: string[] } {
  const signed: string[] = [];
  return {
    signed,
    async signIf(file) {
      signed.push(file);
      return answer;
    },
  };
}

describe('the native resources a signed Windows build signs', () => {
  it('are the .node binaries in resources/native, where electron-builder never looks for files to sign', () => {
    const appOutDir = appFolderWith([
      join('resources', 'native', 'parcel-watcher.node'),
      join('resources', 'app.asar'),
      join('resources', 'elevate.exe'),
      join('resources', 'THIRD_PARTY_NOTICES.txt'),
      'Unity Version Control.exe',
    ]);
    expect(nativeResourcesToSign(appOutDir)).toEqual([join(appOutDir, 'resources', 'native', 'parcel-watcher.node')]);
  });

  it('are none when the build ships no native binary', () => {
    expect(nativeResourcesToSign(appFolderWith([join('resources', 'app.asar')]))).toEqual([]);
  });

  it('is where electron-builder.yml copies the watcher on Windows, and the signed build runs the hook', () => {
    expect(readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8')).toMatch(/to: native\/parcel-watcher\.node/);
    expect(readFileSync(join(ROOT, 'electron-builder.windows-signed.yml'), 'utf8')).toMatch(
      /^afterPack: \.\/scripts\/build\/signNativeResources\.ts$/m,
    );
  });
});

describe('signing the native resources', () => {
  const watcher = join('resources', 'native', 'parcel-watcher.node');

  it('signs each one through electron-builder, on Windows', async () => {
    const appOutDir = appFolderWith([watcher]);
    const packager = packagerThatSigns(true);
    await signNativeResources({ appOutDir, electronPlatformName: 'win32', packager });
    expect(packager.signed).toEqual([join(appOutDir, watcher)]);
  });

  it('fails the build when electron-builder skips one, instead of shipping it unsigned', async () => {
    const appOutDir = appFolderWith([watcher]);
    await expect(
      signNativeResources({ appOutDir, electronPlatformName: 'win32', packager: packagerThatSigns(false) }),
    ).rejects.toThrow(/parcel-watcher\.node wasn't signed/);
  });

  it('leaves other platforms alone: macOS signs everything in the app bundle by itself', async () => {
    const packager = packagerThatSigns(true);
    await signNativeResources({ appOutDir: appFolderWith([watcher]), electronPlatformName: 'darwin', packager });
    expect(packager.signed).toEqual([]);
  });
});
