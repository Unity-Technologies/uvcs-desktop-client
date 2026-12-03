import { readFileSync } from 'node:fs';
import type { CustomEditor } from '@shared/domain/externalApps';
import { join } from 'node:path';
import { DEFAULT_MERGE_TOOL_RULES, SEMANTIC_MERGE_RULE } from '@shared/domain/mergeTools';
import { readLegacyMergeTools } from '../plasticConfig/clientConfMergeTools';
import { readLegacyTools } from '../plasticConfig/externalToolsConf';
import { readLegacyOpenWith } from '../plasticConfig/openWithConf';
import { readRecentBranchesByWorkspace } from '../plasticConfig/recentBranchesConf';
import { legacyMergeToolSettings, sendsCodeToSemanticMerge } from './legacyMergeTools';
import type { SettingsStore } from './SettingsStore';

/**
 * On the first run, takes what the user already set up in the official Desktop client, so the app feels like home:
 * each workspace's recent branches (`plasticgui.conf`), which merge tool opens which files (`client.conf`), and the
 * programs run on objects and files open in (`externaltools.conf`, `openwith.conf`). It only reads, and each only
 * once: `legacySettingsImported`, `legacyMergeToolsImported` and `legacyToolsImported` record it even when there was
 * nothing to read, and from then on the app's own settings are the only source. The app never writes the official
 * client's files. Returns whether any of them ran now, which the start-up record names a first run.
 */
export function importLegacySettings(settings: SettingsStore, legacyConfigFolder: string): boolean {
  const ran = [importRecentBranches(settings, legacyConfigFolder), importMergeTools(settings, legacyConfigFolder), importTools(settings, legacyConfigFolder)];
  return ran.includes(true);
}

function importRecentBranches(settings: SettingsStore, legacyConfigFolder: string): boolean {
  const current = settings.get();
  if (current.legacySettingsImported) return false;
  const legacyRecentBranches = readRecentBranchesByWorkspace(readLegacyFile(legacyConfigFolder, 'plasticgui.conf'));
  settings.update({
    legacySettingsImported: true,
    // What the app recorded itself wins over the official client's.
    recentBranchesByWorkspace: { ...legacyRecentBranches, ...current.recentBranchesByWorkspace },
  });
  return true;
}

/** Imported apart from the recent branches, which came first: a user who ran the app before still gets it, once. */
function importMergeTools(settings: SettingsStore, legacyConfigFolder: string): boolean {
  const current = settings.get();
  if (current.legacyMergeToolsImported) return false;
  const entries = readLegacyMergeTools(readLegacyFile(legacyConfigFolder, 'client.conf'));
  if (entries) settings.update({ legacyMergeToolsImported: true, ...legacyMergeToolSettings(entries, current) });
  // Nothing to import: the default rows, but C# in Semantic Merge for a user who picked their own tool for it.
  else settings.update({ legacyMergeToolsImported: true, mergeToolRules: DEFAULT_MERGE_TOOL_RULES.filter((rule) => rule !== SEMANTIC_MERGE_RULE || sendsCodeToSemanticMerge(current.mergeTool)) });
  return true;
}

/**
 * The external tools become the app's tools, and the "Open with" programs apps to open files in: those the user
 * added already are kept once, and those the app finds itself show once (`externalAppList`).
 */
function importTools(settings: SettingsStore, legacyConfigFolder: string): boolean {
  const current = settings.get();
  if (current.legacyToolsImported) return false;
  const tools = readLegacyTools(readLegacyFile(legacyConfigFolder, 'externaltools.conf')).map((tool, index) => ({ ...tool, id: `tool:imported-${index + 1}` }));
  const added = new Set(current.customEditors.map((editor) => editor.executable));
  const editors: CustomEditor[] = [];
  for (const editor of readLegacyOpenWith(readLegacyFile(legacyConfigFolder, 'openwith.conf'))) {
    if (added.has(editor.executable)) continue;
    added.add(editor.executable);
    editors.push({ ...editor, id: `custom:imported-${editors.length + 1}` });
  }
  settings.update({ legacyToolsImported: true, tools: [...current.tools, ...tools], customEditors: [...current.customEditors, ...editors] });
  return true;
}

/** The file's text; none when it can't be read (no official client, no permission, a folder in its place). */
function readLegacyFile(folder: string, name: string): string {
  try {
    return readFileSync(join(folder, name), 'utf8');
  } catch {
    return '';
  }
}
