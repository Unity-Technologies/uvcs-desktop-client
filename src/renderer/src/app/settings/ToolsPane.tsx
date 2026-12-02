import { Plus } from 'lucide-react';
import type { Tool } from '@shared/domain/tools';
import { rowActionsShown } from '../../lib/rowMenu';
import { Button } from '../../ui/Button';
import { RowActionsButton } from '../../ui/menu/RowActionsButton';
import { openToolDialog } from './ToolDialog';
import { toolRowMenu, toolRows, withSavedTool } from './toolSettings';
import { SettingsGroup } from './SettingsGroup';
import { saveSettings, useSettings } from './useSettings';
import styles from './SettingsDialog.module.css';

/** The user's tools, in the order their menus show them (docs/features/tools.md). */
export function ToolsPane() {
  const { tools } = useSettings();
  const saveTools = (changed: Tool[]): Promise<void> => saveSettings({ tools: changed });
  const withTool = (tool: Tool): Promise<void> => saveTools(withSavedTool(tools, tool));
  const edit = (tool: Tool) => () => openToolDialog(tool, withTool);

  return (
    <>
      <p className={styles.note}>
        Programs you run on what you select, from its menu&apos;s Tools: a script that posts a changeset, a build of a branch, an upload of a file. Each
        runs only when you pick it.
      </p>
      <SettingsGroup title="Tools">
        {tools.length > 0 && (
          <div className={styles.rulesFrame}>
            <div className={styles.rules} role="list" aria-label="Tools">
              {toolRows(tools).map((row, index) => (
                <div key={row.id} className={styles.rule} role="listitem" {...rowActionsShown('onHover')}>
                  <button type="button" className={styles.ruleMain} onClick={edit(tools[index]!)} aria-label={`Edit ${row.name}`}>
                    <span className={styles.oneLine}>{row.name}</span>
                    <span className={`${styles.ruleToolDetail} ${styles.oneLine}`}>{row.runsOn}</span>
                  </button>
                  <RowActionsButton
                    entries={() => toolRowMenu(tools, row.id, edit(tools[index]!), (changed) => void saveTools(changed), () => `tool:${crypto.randomUUID()}`)}
                    label={`Actions for ${row.name}`}
                    place="inline"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        <Button size="small" icon={<Plus size={13} />} onClick={() => openToolDialog(null, withTool)}>
          Add a tool
        </Button>
      </SettingsGroup>
    </>
  );
}
