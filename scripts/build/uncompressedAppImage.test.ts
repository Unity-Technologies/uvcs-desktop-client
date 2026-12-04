import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Arch } from 'app-builder-lib';
import { getAppImageTools } from 'app-builder-lib/out/toolsets/linux.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMPRESSING_MKSQUASHFS,
  STAGED_TOOLS_FOLDER,
  appImageCompressionProblem,
  mksquashfsScript,
  squashfsOffset,
  stageUncompressedTools,
  useUncompressedAppImage,
} from './uncompressedAppImage';

const BUILDER_CONFIG = readFileSync(join(__dirname, '..', '..', 'electron-builder.yml'), 'utf8')
  .replaceAll('\r\n', '\n');

/**
 * A folder laid out as electron-builder's FUSE2 AppImage tools, with each file holding its own name: every host's tool
 * folder (`darwin` on macOS and Windows, `linux-<arch>` on Linux), so electron-builder finds its tools on any OS.
 */
function fakeTools(): { mksquashfs: string; runtime: string } {
  const toolsDir = mkdtempSync(join(tmpdir(), 'appimage-tools-'));
  const hostTools = ['darwin', 'linux-x64', 'linux-arm64'].flatMap((host) => [
    join(host, 'mksquashfs'),
    join(host, 'desktop-file-validate'),
  ]);
  for (const file of [...hostTools, join('lib', 'x64', 'libXss.so.1'), 'runtime-x64']) {
    mkdirSync(join(toolsDir, file, '..'), { recursive: true });
    writeFileSync(join(toolsDir, file), file);
  }
  return { mksquashfs: join(toolsDir, 'linux-x64', 'mksquashfs'), runtime: join(toolsDir, 'runtime-x64') };
}

/** The start of a runtime's ELF header, 64- or 32-bit: where its section headers start, their size and count. */
function elfHeader(bits: 64 | 32, sectionHeaders: { offset: number; size: number; count: number }): Buffer {
  const header = Buffer.alloc(64);
  header.write('\x7fELF', 0, 'latin1');
  header[4] = bits === 64 ? 2 : 1;
  header[5] = 1; // little-endian
  if (bits === 64) {
    header.writeBigUInt64LE(BigInt(sectionHeaders.offset), 0x28);
    header.writeUInt16LE(sectionHeaders.size, 0x3a);
    header.writeUInt16LE(sectionHeaders.count, 0x3c);
  } else {
    header.writeUInt32LE(sectionHeaders.offset, 0x20);
    header.writeUInt16LE(sectionHeaders.size, 0x2e);
    header.writeUInt16LE(sectionHeaders.count, 0x30);
  }
  return header;
}

/** The start of a squashfs 4.0 superblock with these flags. */
function superblock(flags: number, magic = 'hsqs'): Buffer {
  const block = Buffer.alloc(96);
  block.write(magic, 0, 'latin1');
  block.writeUInt16LE(flags, 24);
  return block;
}

// squashfs-tools' superblock flags.
const UNCOMPRESSED_INODES = 0x1;
const UNCOMPRESSED_DATA = 0x2;
const UNCOMPRESSED_FRAGMENTS = 0x8;
const NO_FRAGMENTS = 0x10;
const UNCOMPRESSED_IDS = 0x800;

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

    const hostTools = join(stageDir, 'linux-x64');
    const staged = ['desktop-file-validate', COMPRESSING_MKSQUASHFS, 'mksquashfs'];
    expect(readdirSync(hostTools).sort()).toEqual(staged.sort());
    expect(readFileSync(join(hostTools, 'mksquashfs'), 'utf8')).toBe(mksquashfsScript());
    expect(readFileSync(join(hostTools, COMPRESSING_MKSQUASHFS), 'utf8')).toBe(join('linux-x64', 'mksquashfs'));
    expect(readFileSync(join(stageDir, 'runtime-x64'), 'utf8')).toBe('runtime-x64');
    expect(readFileSync(join(stageDir, 'lib', 'x64', 'libXss.so.1'), 'utf8')).toBe(join('lib', 'x64', 'libXss.so.1'));
  });

  it('stages again over an earlier build\'s tools', () => {
    const stageDir = join(mkdtempSync(join(tmpdir(), 'appimage-stage-')), STAGED_TOOLS_FOLDER);
    stageUncompressedTools(fakeTools(), stageDir);
    stageUncompressedTools(fakeTools(), stageDir);

    const compressing = readFileSync(join(stageDir, 'linux-x64', COMPRESSING_MKSQUASHFS), 'utf8');
    expect(compressing).toBe(join('linux-x64', 'mksquashfs'));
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

  describe('with the staged tools', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    // electron-builder builds with whatever tools the variable names, so a staging it can't find would fall back to its
    // own, compressing mksquashfs without a word. Given the variable, it downloads nothing.
    it('electron-builder runs the staged mksquashfs', async () => {
      // The fake tools, found as electron-builder finds them on this machine (its host's tool folder).
      vi.stubEnv('APPIMAGE_TOOLS_PATH', dirname(fakeTools().runtime));
      const stageDir = join(mkdtempSync(join(tmpdir(), 'appimage-stage-')), STAGED_TOOLS_FOLDER);
      stageUncompressedTools(await getAppImageTools('0.0.0', Arch.x64), stageDir);
      vi.stubEnv('APPIMAGE_TOOLS_PATH', stageDir);

      const tools = await getAppImageTools('0.0.0', Arch.x64);

      expect(readFileSync(tools.mksquashfs, 'utf8')).toBe(mksquashfsScript());
    });
  });

  describe('the built AppImage', () => {
    it('finds the image after the runtime, where its section headers end', () => {
      expect(squashfsOffset(elfHeader(64, { offset: 186_456, size: 64, count: 30 }))).toBe(188_376);
      expect(squashfsOffset(elfHeader(32, { offset: 140_000, size: 40, count: 29 }))).toBe(141_160);
    });

    it('refuses a runtime that is no ELF file', () => {
      expect(() => squashfsOffset(Buffer.alloc(64))).toThrow('The AppImage doesn\'t start with its runtime');
    });

    it('passes an image whose inodes and data are uncompressed', () => {
      const flags = UNCOMPRESSED_INODES | UNCOMPRESSED_DATA | UNCOMPRESSED_FRAGMENTS | NO_FRAGMENTS | UNCOMPRESSED_IDS;
      expect(appImageCompressionProblem(superblock(flags))).toBeUndefined();
    });

    // electron-builder's own mksquashfs ran: the hook's tools weren't used.
    it('fails a compressed image', () => {
      const problemWith = (flags: number) => appImageCompressionProblem(superblock(flags | NO_FRAGMENTS));
      expect(problemWith(0)).toBe("The AppImage's inodes and data are compressed");
      expect(problemWith(UNCOMPRESSED_INODES)).toBe("The AppImage's data are compressed");
      expect(problemWith(UNCOMPRESSED_DATA)).toBe("The AppImage's inodes are compressed");
    });

    it('fails a file with no squashfs image where the runtime ends', () => {
      expect(appImageCompressionProblem(superblock(UNCOMPRESSED_INODES | UNCOMPRESSED_DATA, 'sqsh'))).toBe(
        'The AppImage holds no squashfs image after its runtime',
      );
    });
  });

  it('runs after every build packs, and checks every artifact built', () => {
    expect(BUILDER_CONFIG).toMatch(/^afterPack: \.\/scripts\/build\/uncompressedAppImage\.ts$/m);
    expect(BUILDER_CONFIG).toMatch(/^artifactBuildCompleted: \.\/scripts\/build\/uncompressedAppImage\.ts$/m);
  });

  // The hook stages electron-builder's FUSE2 tools ("0.0.0"): `toolsets.appimage` switches to the static runtime, whose
  // tools are laid out otherwise, and the build fails. A `compression` for the AppImage would change nothing (the
  // script's options come after its `-comp`) but would read as if it chose the AppImage's.
  it('builds with electron-builder\'s default AppImage tools, naming no compression for the AppImage', () => {
    expect(BUILDER_CONFIG).not.toMatch(/^toolsets:/m);
    expect(BUILDER_CONFIG).not.toMatch(/^compression:/m);
    expect(BUILDER_CONFIG).not.toMatch(/^(?:linux|appImage):\n(?: {2}.*\n)*? {2}compression:/m);
    expect(BUILDER_CONFIG).toMatch(/^linux:\n(?: {2}.*\n)*? {2}target: AppImage$/m);
  });
});
