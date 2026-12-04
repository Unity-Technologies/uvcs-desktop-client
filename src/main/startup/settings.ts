import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AppSettings } from '@shared/domain/settings';
import { plasticConfigFolder } from '../plasticConfig/configFolder';
import { importLegacySettings } from '../settings/importLegacySettings';
import { SettingsStore } from '../settings/SettingsStore';

/**
 * The app's own settings, in the user data folder; on the first run, with what the official client had set up
 * (`firstRun`: it was imported now).
 */
export function openSettings(userDataFolder: string): { settings: SettingsStore; firstRun: boolean } {
  const settings = new SettingsStore(join(userDataFolder, 'settings.json'));
  const { firstRun } = importLegacySettings(settings, plasticConfigFolder(process.platform, process.env, homedir()));
  return { settings, firstRun };
}

/** Every window gets the settings once they change in a way some window shows. */
export function sendSettingsChanges(settings: Pick<SettingsStore, 'onChanged'>, send: (settings: AppSettings) => void): void {
  settings.onChanged((changed, changes) => windowsShowAnyOf(changes) && send(changed));
}

/**
 * Read only by the main process as a window opens: the windows' bounds, saved as windows move, and the zoom, saved at
 * each zoom step, which each page hears on its own (`pageZoomChanged`).
 */
const READ_AS_WINDOWS_OPEN: readonly string[] = ['windowBounds', 'pageWindowBounds', 'zoomLevel'] satisfies (keyof AppSettings)[];

/** Whether some window shows a setting among `changes`: none shows those read only as a window opens. */
export function windowsShowAnyOf(changes: Partial<AppSettings>): boolean {
  return Object.keys(changes).some((key) => !READ_AS_WINDOWS_OPEN.includes(key));
}
