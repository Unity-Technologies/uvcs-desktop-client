import { Plus } from 'lucide-react';
import type { MergeToolRule } from '@shared/domain/mergeTools';
import type { MenuEntry } from '../../lib/actions';
import { useMergeTools } from '../../features/merge/mergeTools/useMergeTools';
import { rowActionsShown } from '../../lib/rowMenu';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { ActionContextMenu } from '../../ui/menu/ActionContextMenu';
import { RowActionsButton } from '../../ui/menu/RowActionsButton';
import { openMergeRuleDialog } from './MergeRuleDialog';
import { rowMenuEntries } from './mergeToolRules';
import { EVERY_OTHER_FILE, mergeToolRows, rowTarget, type MergeToolRowView } from './mergeToolRows';
import { SettingsGroup } from './SettingsGroup';
import { useFilesFit } from './useFilesFit';
import { saveSettings, useSettings } from './useSettings';
import styles from './SettingsDialog.module.css';

/** Which merge tool opens which files, tried top to bottom, and how resolving one by one goes on. */
export function MergeToolsPane() {
  const list = useMergeTools();
  const { mergeTool, mergeToolRules, askWhenMergeToolClosesUnsaved } = useSettings();
  const [filesCell, fits] = useFilesFit();
  const rows = mergeToolRows(mergeToolRules, mergeTool, list, fits);
  const targetOf = (id: string) => rowTarget(id, mergeToolRules, mergeTool);
  const saveRules = (rules: MergeToolRule[]): void => void saveSettings({ mergeToolRules: rules });

  return (
    <>
      <p className={styles.note}>
        A merge tool opens only when you ask, on one conflicting file or on each in turn. The first row that matches a file
        opens it; any tool can open it from the merge page too.
      </p>
      <SettingsGroup title="Open conflicts in">
        <div className={styles.rulesFrame}>
          <div className={styles.rules} role="list" aria-label="Merge tool by file type">
            {rows.map((row, index) => (
              <MergeToolRow
                key={row.id}
                row={row}
                filesRef={index === 0 ? filesCell : undefined}
                onEdit={() => openMergeRuleDialog(targetOf(row.id))}
                menu={rowMenuEntries(mergeToolRules, row.id === EVERY_OTHER_FILE ? null : row.id, () => openMergeRuleDialog(targetOf(row.id)), saveRules)}
              />
            ))}
          </div>
        </div>
        <Button size="small" icon={<Plus size={13} />} onClick={() => openMergeRuleDialog({ kind: 'rule', rule: null })}>
          Add a file type
        </Button>
      </SettingsGroup>
      <SettingsGroup title="Resolving one by one">
        <Checkbox
          label="Ask before opening the next file when one is closed without saving"
          checked={askWhenMergeToolClosesUnsaved}
          onChange={(ask) => void saveSettings({ askWhenMergeToolClosesUnsaved: ask })}
        />
      </SettingsGroup>
    </>
  );
}

/** A row, read-only and one line: its file types, what opens them, and its "…" menu on hover or focus. Clicking it edits it. */
interface MergeToolRowProps {
  row: MergeToolRowView;
  /** On one row's files cell: how wide the files column is (`useFilesFit`). */
  filesRef?: (element: HTMLElement | null) => void;
  onEdit: () => void;
  menu: MenuEntry[];
}

function MergeToolRow({ row, filesRef, onEdit, menu }: MergeToolRowProps) {
  const ToolIcon = row.toolIcon;
  return (
    <ActionContextMenu entries={() => menu}>
      <div className={styles.rule} role="listitem" {...rowActionsShown('onHover')}>
        <button type="button" className={styles.ruleMain} onClick={onEdit} aria-label={row.label}>
          <span ref={filesRef} className={styles.ruleFiles} data-code={row.filesAreCode || undefined} data-tip={row.filesTip}>
            <span className={styles.ruleFilesShown}>{row.files}</span>
            {row.moreFiles > 0 && <span className={styles.ruleFilesMore}> +{row.moreFiles}</span>}
          </span>
          <span className={styles.ruleTool} data-missing={row.missing || undefined} data-tip={row.toolTip}>
            <span className={styles.ruleToolIcon}>{ToolIcon && <ToolIcon size={16} />}</span>
            <span className={styles.ruleToolName}>{row.toolName}</span>
            {row.toolDetail && <span className={styles.ruleToolDetail}>{row.toolDetail}</span>}
          </span>
        </button>
        <RowActionsButton entries={menu} label={row.menuLabel} place="inline" focusable />
      </div>
    </ActionContextMenu>
  );
}
