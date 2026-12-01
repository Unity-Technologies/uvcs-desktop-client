import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileInTar, lockedBinaryPackage, matchesIntegrity, NATIVE_WATCHER_PLATFORMS, stagedBinaryPath } from './watcherBinary';

const ROOT = join(__dirname, '..', '..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** A tar archive holding `files`, as npm packs a package (ustar headers, 512-byte blocks). */
function tarOf(files: Record<string, Buffer>): Buffer {
  const blocks: Buffer[] = [];
  for (const [name, content] of Object.entries(files)) {
    const header = Buffer.alloc(512);
    header.write(name, 0, 'utf8');
    header.write(content.length.toString(8).padStart(11, '0'), 124, 'utf8');
    header.write('ustar', 257, 'utf8');
    blocks.push(header, content, Buffer.alloc((512 - (content.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

describe('the native watcher binary', () => {
  it('is pinned by package-lock.json for every platform and architecture the app packs it for', () => {
    for (const [platform, arch] of [['darwin', 'x64'], ['darwin', 'arm64'], ['win32', 'x64'], ['win32', 'arm64']]) {
      const locked = lockedBinaryPackage(read('package-lock.json'), platform, arch);
      expect(locked.name).toBe(`@parcel/watcher-${platform}-${arch}`);
      expect(locked.integrity).toMatch(/^sha512-/);
    }
  });

  it('is the version of @parcel/watcher the app depends on, exactly', () => {
    const { devDependencies } = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> };
    expect(lockedBinaryPackage(read('package-lock.json'), 'win32', 'arm64').version).toBe(devDependencies['@parcel/watcher']);
  });

  it('is taken from an archive only when it matches the integrity hash', () => {
    const archive = Buffer.from('the archive');
    const integrity = `sha512-${createHash('sha512').update(archive).digest('base64')}`;
    expect(matchesIntegrity(archive, integrity)).toBe(true);
    expect(matchesIntegrity(Buffer.from('tampered'), integrity)).toBe(false);
    expect(matchesIntegrity(archive, 'sha1-abc')).toBe(false);
  });

  it("is read out of the package's archive", () => {
    const binary = Buffer.alloc(1300, 7);
    const tar = tarOf({ 'package/package.json': Buffer.from('{}'), 'package/watcher.node': binary, 'package/LICENSE': Buffer.from('MIT') });
    expect(fileInTar(tar, 'package/watcher.node')).toEqual(binary);
    expect(() => fileInTar(tar, 'package/missing.node')).toThrow();
  });

  it('is staged by the afterExtract hook and copied outside app.asar on Windows and macOS only', () => {
    const builder = read('electron-builder.yml');
    expect(builder).toMatch(/^afterExtract: \.\/scripts\/build\/watcherBinary\.ts\s*$/m);
    const files = builder.slice(builder.indexOf('\nfiles:'), builder.indexOf('\nnpmRebuild:'));
    expect(files).toContain("- '!out/native/**'");
    expect(NATIVE_WATCHER_PLATFORMS).toEqual(['darwin', 'win32']);
    const macFrom = stagedBinaryPath('darwin', '${arch}').split('\\').join('/');
    expect(builder).toContain(`- from: ${macFrom}\n      to: native/parcel-watcher.node`);
    const windowsFolder = join(stagedBinaryPath('win32', '${arch}'), '..').split('\\').join('/');
    expect(builder).toContain(`- from: ${windowsFolder}\n      to: native\n      filter: [parcel-watcher.node]`);
  });

  it('is signed in signed Windows builds as electron-builder copies its folder: signExts names .node', () => {
    expect(read('electron-builder.windows-signed.yml')).toMatch(/^\s+signExts: \['\.node'\]$/m);
  });

  it("is credited in the app's third-party notices", () => {
    expect(read('electron.vite.config.ts')).toContain("resolve(__dirname, 'node_modules/@parcel/watcher/package.json')");
  });

  it('is signed with the Windows app', () => {
    expect(read('electron-builder.windows-signed.yml')).toMatch(/signExts: \['\.node'\]/);
  });
});
