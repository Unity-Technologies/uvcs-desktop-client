import { join } from 'node:path';

export interface BindingPlace {
  packaged: boolean;
  /** The packaged app's resources folder (`process.resourcesPath`). */
  resourcesPath: string;
  platform: NodeJS.Platform;
  arch: string;
  /** Finds a file of an installed package (`require.resolve`), outside a packaged app. */
  resolvePackageFile: (request: string) => string;
}

/** Where a packaged app keeps the native watcher's binary, outside `app.asar` (electron-builder.yml `extraResources`). */
export const PACKAGED_BINDING = join('native', 'parcel-watcher.node');

/**
 * The native watcher's binary for this platform and architecture: beside the packaged app's resources, or in the
 * platform's `@parcel/watcher-<platform>-<arch>` package while developing.
 */
export function parcelBindingPath({ packaged, resourcesPath, platform, arch, resolvePackageFile }: BindingPlace): string {
  if (packaged) return join(resourcesPath, PACKAGED_BINDING);
  return resolvePackageFile(`@parcel/watcher-${platform}-${arch}/watcher.node`);
}
