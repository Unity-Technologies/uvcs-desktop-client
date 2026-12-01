import { ArrowDownToLine } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UpdateResolutions } from '@shared/domain/incoming';
import type { PartialIncomingChanges, PartialIncomingItem } from '@shared/domain/incoming';
import { useWorkspaceInfo } from '../../app/workspace/useWorkspace';
import { folderListScope } from '../../components/collapsedFoldersStore';
import { FileTreeCell } from '../../components/FileTreeCell';
import { FileTreeList } from '../../components/FileTreeList';
import { ItemPathRow } from '../../components/ItemPathRow';
import { TreeFolderLabel } from '../../components/TreeFolderLabel';
import { useChangeFilter } from '../../components/useChangeFilter';
import { useGroupedFileTree } from '../../components/useGroupedFileTree';
import { branchLabel } from '../../lib/branchLabels';
import { hidesEveryRow } from '../../lib/hidesEveryRow';
import { itemsIn } from '../../lib/itemRange';
import { folderItemCount, type PathTreeRow } from '../../lib/pathTree';
import { EMPTY_SELECTION, singleSelection, type SelectionState } from '../../lib/selection';
import { pluralize } from '../../lib/text';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { EmptyState } from '../../ui/EmptyState';
import { NoMatches } from '../../ui/NoMatches';
import { ConflictStatusChip } from '../merge/ConflictStatusChip';
import { fileConflictStatus, fileConflictTool } from '../merge/mergeStatus';
import { ResolveRunControl, useRunOffer } from '../merge/mergeTools/ResolveRunControl';
import { useResolveRun } from '../merge/mergeTools/useResolveRun';
import { useFileMergers } from '../merge/mergeTools/useMergeTools';
import { FileConflictPanel } from '../merge/resolve/FileConflictPanel';
import { useFileConflicts } from '../merge/resolve/useFileConflicts';
import { IncomingFileDiff } from './IncomingDetail';
import { IncomingPanes } from './IncomingPanes';
import { updatePartialToIncoming } from './updateOperations';
import { firstPartialItemKey, partialItemGroups, partialItemKey, partialSelectionDetail } from './partialIncomingItems';
import {
  canUpdateSelection,
  mergedItems,
  partialGroupCheckState,
  partialItemChecked,
  partialUpdateMessage,
  partialUpdateSelection,
  withItemsChecked,
  type PartialMerges,
  type UncheckedItems,
} from './partialIncomingSelection';
import { PARTIAL_ITEM_FACTS, PARTIAL_VIEW_OFFER, partialItemAt, partialItemStatus, partialItemTones, partialItemTreeGroups } from './partialIncomingTree';
import { partialUpdateConflicts } from './partialUpdateConflicts';
import { UPDATE_LABELS, updateConflictFiles } from './updateConflictFiles';
import barStyles from './UpdateBar.module.css';

interface PartialIncomingSessionProps {
  workspacePath: string;
  incoming: PartialIncomingChanges;
  /** The view's header, saying the words given. */
  header: (subtitle: string) => ReactNode;
}

const pathOf = (item: PartialIncomingItem): string => item.path;

/**
 * Incoming in a partial workspace: it loads no one changeset, so it lists the items the branch head would change,
 * grouped by what the branch did to them, as every list of changed files does, with each item's diff, and updates to
 * the items checked. A file changed here and on the branch is merged beside the list, as in a workspace on a changeset,
 * and the update applies the merges it brings.
 */
export function PartialIncomingSession({ workspacePath, incoming, header }: PartialIncomingSessionProps) {
  const repository = useWorkspaceInfo().data?.repository;
  const items = incoming.items;
  const filter = useChangeFilter(items, pathOf, partialItemTones, { isViewFilter: true, viewOffer: PARTIAL_VIEW_OFFER });
  const content = useMemo(() => ({ groups: partialItemTreeGroups(partialItemGroups(filter.visible)) }), [filter.visible]);
  const hidesAll = hidesEveryRow(items.length, filter.visible.length);
  const [selection, setSelection] = useState<SelectionState>(EMPTY_SELECTION);
  const { rows, tree, toggleCollapsed, rowKeyOf, folding } = useGroupedFileTree(
    content,
    items,
    partialItemKey,
    folderListScope(workspacePath, 'incoming:partial'),
    PARTIAL_ITEM_FACTS,
    selection.anchor,
  );
  const selected = partialItemAt(items, rows, selection.anchor);
  const detail = partialSelectionDetail(items, selected ? partialItemKey(selected) : null, repository);

  useEffect(() => {
    const first = firstPartialItemKey(partialItemGroups(items));
    if (!selection.anchor && first) setSelection(singleSelection(rowKeyOf(first)));
  }, [selection.anchor, items, rowKeyOf]);

  const conflicts = useMemo(() => partialUpdateConflicts(items, repository), [items, repository]);
  // Resolving the files one by one in a merge tool: the selection follows the file it opens.
  const showConflict = (path: string): void => {
    const item = items.find((each) => each.conflict && each.path === path);
    if (item) setSelection(singleSelection(rowKeyOf(partialItemKey(item))));
  };
  const conflictedFiles = useMemo(() => updateConflictFiles(conflicts), [conflicts]);
  const { states, decide, reset, resolveInTool, openFile } = useFileConflicts(workspacePath, conflictedFiles, UPDATE_LABELS);
  const { mergerFor } = useFileMergers();
  const run = useResolveRun({ states, mergerFor, resolveInTool, onOpen: showConflict, onEnd: () => undefined });
  const runPlans = useRunOffer(states, run);
  const conflictStates = new Map(states.map((state) => [state.file.key, state]));
  const selectedConflict = selected ? conflictStates.get(selected.path) : undefined;
  const shownConflictKey = selected?.conflict ? selectedConflict?.file.key : undefined;
  // A binary's versions are read only while it shows.
  useEffect(() => openFile(shownConflictKey), [openFile, shownConflictKey]);

  const [unchecked, setUnchecked] = useState<UncheckedItems>(() => new Set());
  const toBring = useMemo(() => partialUpdateSelection(items, unchecked), [items, unchecked]);
  const merges: PartialMerges = {
    mergeable: new Set(conflicts.map((conflict) => conflict.path)),
    pending: new Set(states.filter((state) => !state.resolution).map((state) => state.file.key)),
  };
  const merged = mergedItems(toBring, merges);
  const [updating, setUpdating] = useState(false);
  const update = async () => {
    setUpdating(true);
    try {
      const mergedPaths = new Set(merged.map((item) => item.path));
      const resolutions: UpdateResolutions = {};
      for (const state of states) if (mergedPaths.has(state.file.key) && state.resolution) resolutions[state.file.key] = state.resolution;
      await updatePartialToIncoming(workspacePath, incoming, toBring, { conflicts: conflicts.filter((conflict) => mergedPaths.has(conflict.path)), resolutions });
    } finally {
      setUpdating(false);
    }
  };

  const checkboxFor = (held: readonly PartialIncomingItem[], label: string) => (
    <Checkbox
      checked={partialGroupCheckState(held, unchecked)}
      ariaLabel={label}
      focusable={false}
      onChange={(checked) => setUnchecked(withItemsChecked(unchecked, held, checked))}
    />
  );

  const conflictMark = (path: string) => {
    const state = conflictStates.get(path);
    return state && <ConflictStatusChip status={fileConflictStatus(state)} labels={UPDATE_LABELS} tool={fileConflictTool(state)} compact />;
  };

  const renderItem = (row: PathTreeRow<PartialIncomingItem>, level: number) => {
    if (row.type === 'folder') {
      return (
        <FileTreeCell depth={level} tree={tree} folder>
          <TreeFolderLabel
            name={row.name}
            collapsed={row.collapsed}
            count={folderItemCount(row)}
            before={checkboxFor(itemsIn(row.held), `Bring everything in ${row.path}`)}
            status={row.item && partialItemStatus(row.item)}
            deleted={row.item?.kind === 'removed'}
          />
        </FileTreeCell>
      );
    }
    const item = row.item;
    return (
      <FileTreeCell depth={level} tree={tree} folder={false}>
        <Checkbox
          checked={partialItemChecked(item, unchecked)}
          ariaLabel={`Bring ${item.path}`}
          focusable={false}
          onChange={(checked) => setUnchecked(withItemsChecked(unchecked, [item], checked))}
        />
        <ItemPathRow path={item.path} itemType={item.isDirectory ? 'directory' : 'file'} nameOnly={row.depth > 0} oldPath={item.oldPath} status={partialItemStatus(item)} />
        {item.conflict && conflictMark(item.path)}
      </FileTreeCell>
    );
  };

  return (
    <>
      {header(`${pluralize(items.length, 'item')} from ${branchLabel(incoming.branch)}`)}
      <div className={barStyles.bar}>
        <ArrowDownToLine size={15} className={barStyles.icon} />
        <span className={barStyles.text}>{partialUpdateMessage(incoming.branch, toBring, unchecked, merges)}</span>
        {(run.progress || runPlans.length > 0) && <ResolveRunControl states={states} run={run} plans={runPlans} />}
        {(merged.length > 0 || canUpdateSelection(toBring, merges)) && (
          <Button variant="primary" loading={updating} disabled={!canUpdateSelection(toBring, merges)} onClick={() => void update()}>
            {merged.length > 0 ? 'Update and apply merges' : 'Update workspace'}
          </Button>
        )}
      </div>
      <IncomingPanes
        list={
          <FileTreeList
            rows={rows}
            tree={tree}
            toggleCollapsed={toggleCollapsed}
            folding={folding}
            renderItem={renderItem}
            groupBefore={(group, held) => checkboxFor(itemsIn(held), `Bring every item in ${group.title}`)}
            query={filter.query}
            filterBar={filter.bar}
            selection={selection}
            onSelectionChange={setSelection}
            label="Incoming items"
            noMatches={hidesAll && <NoMatches noun="items" onClear={filter.clear} />}
          />
        }
        detail={
          selected?.conflict && selectedConflict ? (
            <FileConflictPanel
              key={selectedConflict.file.key}
              workspacePath={workspacePath}
              state={selectedConflict}
              labels={UPDATE_LABELS}
              yoursInWorkspace
              toolActions={{ resolveIn: (key, merger) => void resolveInTool(key, merger), run: run.progress, runOffered: runPlans.length > 0 }}
              onDecide={(decision) => decide(selectedConflict.file.key, decision)}
              onStartOver={() => reset(selectedConflict.file.key)}
            />
          ) : detail.kind === 'diff' ? (
            <IncomingFileDiff key={detail.entry.path} workspacePath={workspacePath} file={detail.entry} />
          ) : (
            <EmptyState title={detail.title} />
          )
        }
      />
    </>
  );
}
