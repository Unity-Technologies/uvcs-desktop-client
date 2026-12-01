/**
 * Signs the native binaries a Windows build ships in `resources/native` (the workspace watcher's .node, copied there by
 * electron-builder.yml's `extraResources`): electron-builder's `afterPack` hook in electron-builder.windows-signed.yml.
 * electron-builder signs only the files at the top of the app's folder and under `resources/app.asar.unpacked`, never
 * the rest of `resources`, whatever `signExts` names; unsigned, the watcher fails the release's check
 * (`verifyWindowsSignatures.ts`), and Smart App Control may refuse to load it. `afterPack` runs once the resources are
 * copied and before the installer is built, so the signed file is the one each installer carries. Each file is signed
 * through electron-builder's own `signIf`, so it goes through the same sign hook as the rest
 * (scripts/build/signWindows.ts). macOS signs everything in the app bundle by itself.
 *
 * One file with no relative imports: electron-builder imports it under Node's own TypeScript support, which needs
 * explicit `.ts` extensions the type checker refuses.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** What the hook uses of electron-builder's `AfterPackContext`; on Windows, `packager` is its `WinPackager`. */
export interface NativeResourcesContext {
  appOutDir: string;
  electronPlatformName: string;
  packager: unknown;
}

interface FileSigner {
  signIf(file: string): Promise<boolean>;
}

/** The .node binaries of an unpacked app (`appOutDir`) that sit in `resources/native`, sorted. */
export function nativeResourcesToSign(appOutDir: string): string[] {
  const folder = join(appOutDir, 'resources', 'native');
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith('.node'))
    .sort()
    .map((name) => join(folder, name));
}

/** Signs each native binary of a Windows build, and fails the build when electron-builder skips one. */
export async function signNativeResources({ appOutDir, electronPlatformName, packager }: NativeResourcesContext): Promise<void> {
  if (electronPlatformName !== 'win32') return;
  const signer = packager as FileSigner;
  for (const file of nativeResourcesToSign(appOutDir)) {
    // `signIf` answers false when `signExts` or `signExecutable` leave the file out: shipping it unsigned would fail
    // the release later, on Windows, so the build stops here and says why.
    if (!(await signer.signIf(file))) throw new Error(`${file} wasn't signed: electron-builder.windows-signed.yml's signExts must name .node.`);
  }
}

export default signNativeResources;
