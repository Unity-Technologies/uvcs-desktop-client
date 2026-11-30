import { GitMerge } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { workspacePlace } from '@shared/domain/place';
import type { Changelist, PendingChange, PendingChangesSnapshot } from '@shared/domain/pendingChanges';
import { recentCommentsOffer } from '@shared/domain/recentComments';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { folderListScope } from '../../components/collapsedFoldersStore';
import { useChangeFilter } from '../../components/useChangeFilter';
import { viewOfferFor } from '../../components/fileListViewMenuModel';
import { useFileListViewStore } from '../../components/fileListViewStore';
import { ListToolbar } from '../../components/ListToolbar';
import { useRankedOrder } from '../../components/useRankedOrder';
import { FileTreeFoldingContext } from '../../components/fileTreeFolding';
import { selectAfterLeaving } from '../../app/navigation/leaveGuard';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { useSettings } from '../../app/settings/useSettings';
import { useRepositoryGuidRead } from '../../app/workspace/repositoryGuid';
import { branchWorkedOn } from '../../components/workingObject';
import { singleSelection } from '../../lib/selection';
import { shownRowsOf, withMetas } from '../../lib/unityMetaPairs';
import { useSettledValue } from '../../lib/useSettled';
import { HighlightQuery } from '../../ui/Highlight';
import { NoMatches } from '../../ui/NoMatches';
import { ListSkeleton } from '../../ui/Skeleton';
import type { DetailsWidthLimits } from '../../components/detailsPaneStore';
import { RememberedSplitPane } from '../../components/RememberedSplitPane';
import { Stowable } from '../../ui/Stowable';
import { useCollapseWithHost, useDiffExpanded } from '../../components/diffExpansionStore';
import { ExpandableDiffContext } from '../../components/expandableDiffContext';
import { useChangeset } from '../changesets/useChangeset';
import { settlingOnOf, useFileSteps } from '../diff/viewer/fileSteps';
import { useKnownIncomingSummary } from '../incoming/useKnownIncomingSummary';
import { FindInFilesButton, FindInFilesPane } from '../findInFiles/FindInFilesPane';
import { MergeTaskSuggestion } from '../mergeTask/MergeTaskSuggestion';
import { ReviewModeButton } from '../review/ReviewModeButton';
import { isAllReviewed } from '../review/reviewStatus';
import { BulkPrivateNotice } from './BulkPrivateNotice';
import { ChangeSelectionPane } from './ChangeSelectionPane';
import { ChangesList } from './ChangesList';
import { ChangesSummaryBar } from './ChangesSummaryBar';
import { useDeleteChangesCommand } from './useDeleteChangesCommand';
import { CheckinAfterUpdateNotice } from './CheckinAfterUpdateNotice';
import { CheckinPanel } from './CheckinPanel';
import { LockedByOthersNotice } from './locks/LockedByOthersNotice';
import { usePendingLocks } from './locks/usePendingLocks';
import type { PendingReview } from './review/usePendingReview';
import { behindBranch, behindDescription } from './checkinBehind';
import { checkinAfterUpdateMessage, useCheckinAfterUpdateStore } from './checkinAfterUpdate';
import { undoUnchangedCheckouts } from './checkinOperations';
import { isCheckinCandidate, matchesBranch } from './changeCategories';
import { changeKey, changesUnderRow, firstChangeKeyOf, type ChangeRow } from './changeRows';
import { indexPending, pathsCheckedTogether } from './checkinDependencies';
import { changesDiffs, changesPanesState } from './changesPanesState';
import { changesByChangelist, prepareChangelistCheckin, preparedChangelistNote } from './changelistCheckin';
import { changelistHasMenu, changelistMenu } from './changelistMenu';
import { moveToChangelist } from './changelistOperations';
import { changeTones, PENDING_CHANGE_FACTS } from './changeTone';
import { checkinDraftOf, useCheckinChoice, useCheckinDraftStore } from './checkinDraftStore';
import { pendingChangeMenu } from './pendingChangeMenu';
import { pairPendingMetas } from './pendingMetaPairs';
import { addFilterRules, openChange, undoChanges } from './pendingChangeOperations';
import { usePendingChangesViewStore } from './pendingChangesViewStore';
import { useChangeRows } from './useChangeRows';
import { useChangesFindInFiles } from './useChangesFindInFiles';
import { useCheckinPanelSubmit } from './useCheckinPanelSubmit';
import type { CheckinMode } from './checkinButton';
import { checkinFactsOf, shownChecksOf, currentChoice, type PreparedChangelist, preparedStillPending } from './checkinSelection';
import { useCheckinSelection } from './useCheckinSelection';
import { useSortedChanges } from './useSortedChanges';
import styles from './PendingChangesView.module.css';
import type { CommentFieldHandle } from '../../components/commentEditor/commentFieldProps';

const changePath = (change: PendingChange): string => change.path;
const NO_CHANGES: PendingChange[] = [];
const NO_CHANGELISTS: Changelist[] = [];

interface PendingChangesPanesProps {
  workspacePath: string;
  workspace: WorkspaceInfo | undefined;
  /** The changes read; undefined until they are read the first time, while the list shows a skeleton of its rows. */
  snapshot: PendingChangesSnapshot | undefined;
  /** Beside the list, where the diff goes, once nothing is pending: the empty state, or what was just checked in. */
  nothingPending: ReactNode;
  /** Review mode on the changes: the view keeps it while nothing is pending too, to see bursts and drop old marks. */
  review: PendingReview;
  /** When the snapshot was read: locks are read again with the changes, at most every 30 s. */
  readAt: number;
}

/**
 * The list of changes and the check-in panel: remembered as they were left, giving way first as the window narrows so
 * the diff beside them keeps room. 440 by default, up from 380, so Find in files' results, which take the same column,
 * show more of each line.
 */
const LIST_WIDTH: DetailsWidthLimits = { initial: 440, min: 260, max: 720, restMin: 480 };
const LIST_WIDTH_KEY = 'pendingChangesList';

/**
 * The list of changes and the check-in panel, beside the diff of the change selected. It keeps this shape from the
 * first read on: a skeleton of rows while the changes load, and "0 files" beside `nothingPending` once nothing is.
 */
export function PendingChangesPanes({ workspacePath, workspace, snapshot, nothingPending, review, readAt }: PendingChangesPanesProps) {
  const incomingSummary = useKnownIncomingSummary();
  const settings = useSettings();
  // Recent comments are kept by the repository's GUID, read as their menu first opens (or by a check-in), not on sight.
  const [recentCommentsOpened, setRecentCommentsOpened] = useState(false);
  const repositoryGuid = useRepositoryGuidRead(workspace?.repository, { read: recentCommentsOpened });
  // Only what the list shows: dragging the description's height or typing the comment doesn't render the list again.
  const layout = useFileListViewStore((state) => state.layout);
  const groupByStatus = useFileListViewStore((state) => state.groupByStatus);
  const grouping = usePendingChangesViewStore((state) => state.grouping);
  const setGrouping = usePendingChangesViewStore((state) => state.setGrouping);
  const checkinChoice = useCheckinChoice(workspacePath);
  const setIncluded = useCheckinDraftStore((state) => state.setIncluded);
  const includeEverything = useCheckinDraftStore((state) => state.includeEverything);
  const [selection, setSelection] = useViewSelection('changes');
  const diffExpanded = useDiffExpanded();
  const summaryRef = useRef<CommentFieldHandle>(null);
  // Back to checking in each time Changes shows, as a shelve is a detour.
  const [checkinMode, setCheckinMode] = useState<CheckinMode>('checkin');

  const allChanges = snapshot?.changes ?? NO_CHANGES;
  const changelists = snapshot?.changelists ?? NO_CHANGELISTS;
  const changelistChanges = useMemo(() => changesByChangelist(allChanges), [allChanges]);
  const locks = usePendingLocks(workspacePath, workspace?.repository, allChanges, readAt);
  // Sorted once for the layout; filtering keeps the order, so typing in the filter or opening a folder never sorts again.
  const sorted = useSortedChanges(allChanges);
  const { visible: filtered, query, clear: clearChangeFilter, bar: filterBar } = useChangeFilter(sorted, changePath, changeTones, {
    isViewFilter: true,
    reading: !snapshot,
    actions: (
      <>
        {/* Find in files takes the list's column while open (docs/features/find-in-files.md "In Changes"). */}
        <FindInFilesButton onClick={() => find.panel.setOpen(true)} />
        <ReviewModeButton place={workspacePlace(workspacePath)} />
      </>
    ),
    viewOffer: viewOfferFor(PENDING_CHANGE_FACTS, { statusGroups: true, changelists: grouping === 'changelist' }),
    onChangelistsChange: (on) => setGrouping(on ? 'changelist' : 'none'),
  });
  const order = useRankedOrder(sorted, PENDING_CHANGE_FACTS);
  // Each Unity `.meta` rides on its asset's row, paired before filtering so a filter never splits a pair: a row shows
  // while its asset or its meta matches, and review mode narrows rows, as it counts them (`pairedReviewStatusOf`).
  const pairs = useMemo(() => pairPendingMetas(sorted), [sorted]);
  const shownRows = useMemo(() => review.narrow(shownRowsOf(pairs, filtered)), [review.narrow, pairs, filtered]);
  // What the rows shown hold, metas included: what the check-in boxes and the header's box act on.
  const changes = useMemo(() => withMetas(shownRows, pairs.metaOf), [shownRows, pairs]);
  const clearFilter = (): void => {
    clearChangeFilter();
    review.showAll();
  };
  const { rows, changesByKey, fileKeys, levels, checkboxInset, folding, toggleCollapsed } = useChangeRows({
    changes: shownRows,
    changelists,
    layout,
    grouping,
    groupByStatus,
    order,
    scope: folderListScope(workspacePath, 'changes'),
  });
  // The sorted list, which the filter gives back as it is when nothing filters: nothing is hidden to count.
  // Indexed once per read of the changes: checking a box looks up only the folders above what was clicked.
  const index = useMemo(() => indexPending(sorted), [sorted]);
  const facts = useMemo(() => checkinFactsOf(sorted), [sorted]);
  const listed = useMemo(() => ({ all: sorted, matchingFilter: filtered, index, facts }), [sorted, filtered, index, facts]);
  const checkinSelection = useCheckinSelection(listed, checkinChoice);
  const { isIncluded, included, hiddenIncludedCount, upload, shelvable, shelvableUpload, bulkPrivate } = checkinSelection;
  const shownCandidates = useMemo(() => changes.filter(isCheckinCandidate), [changes]);
  const shownChecks = useMemo(() => shownChecksOf(shownCandidates, changes, filtered, checkinSelection), [shownCandidates, changes, filtered, checkinSelection]);
  const allReviewed = useMemo(() => isAllReviewed(review.on, included, review.statusOf), [review.on, included, review.statusOf]);
  const { mergeChanges, onlyNeverCheckedIn } = useMemo(
    () => ({ mergeChanges: allChanges.filter((change) => change.mergeInfo), onlyNeverCheckedIn: allChanges.length > 0 && matchesBranch(allChanges) }),
    [allChanges],
  );
  const branchName = branchWorkedOn(workspace?.selector);
  const behind = behindBranch(incomingSummary, branchName, mergeChanges.length > 0);
  const checkinAfterUpdate = useCheckinAfterUpdate(workspacePath, workspace, branchName, included.length);
  const submit = useCheckinPanelSubmit(
    { workspacePath, included, hiddenIncludedCount, allChanges, behind: behind !== null, bulkPrivate, warnOnEmptyComment: settings.warnOnEmptyComment },
    shelvable,
    summaryRef,
  );
  useMergeComment(workspacePath, snapshot);
  useEndPreparedWhenGone(workspacePath, snapshot, checkinChoice.prepared);
  const preparedNote = useMemo(() => preparedChangelistNote(currentChoice(checkinChoice, allChanges).prepared), [checkinChoice, allChanges]);

  const focused = selection.anchor === null ? undefined : changesByKey.get(selection.anchor);
  const diffSlot = useRef<HTMLDivElement>(null);
  const find = useChangesFindInFiles({
    workspacePath,
    changes: shownRows,
    select: (change, selected) =>
      selectAfterLeaving(selection, singleSelection(changeKey(change)), (next) => {
        setSelection(next);
        selected();
      }),
    shownPath: focused?.path,
    diff: diffSlot,
  });
  const selectedChanges = useMemo(
    () => [...selection.selected].flatMap((key) => changesByKey.get(key) ?? []),
    [selection.selected, changesByKey],
  );
  useDeleteChangesCommand(workspacePath, selectedChanges, pairs.metaOf);
  // Holding ↓ moves through the list at once; the diff (a read and an editor to lay out) follows where it stops.
  const diffChange = useSettledValue(focused, selection.anchor ?? '') ?? focused;
  // A folder or changelist the keyboard (or a click) is on.
  const focusedFolder = focused ? undefined : rows.find((row): row is Exclude<ChangeRow, { type: 'file' }> => row.type !== 'file' && row.key === selection.anchor);
  // Every row in order: a folder whose `.meta` diff shows steps on from its place to the nearest file.
  const rowOrder = useMemo(() => rows.map((row) => row.key), [rows]);
  const fileSteps = useFileSteps({
    keys: fileKeys,
    rowOrder,
    // The list on another change than the diff shows, until it settles: presses meanwhile are that change's.
    settlingOn: settlingOnOf(focused, diffChange),
    current: selection.anchor,
    select: (key, selected) =>
      selectAfterLeaving(selection, singleSelection(key), (next) => {
        selected();
        setSelection(next);
      }),
    pathOf: (key) => changesByKey.get(key)?.path ?? key,
  });

  // Keep something selected, so the diff pane is useful from the start and after the selected file goes away.
  const firstChangeKey = firstChangeKeyOf(rows);
  useEffect(() => {
    if (!focused && !focusedFolder && firstChangeKey) setSelection(singleSelection(firstChangeKey));
  }, [focused, focusedFolder, firstChangeKey]);

  // What the clicked changes need goes with them, and what needs them comes out with them (`pathsCheckedTogether`).
  const setIncludedChanges = (selected: PendingChange[], include: boolean): void =>
    setIncluded(workspacePath, pathsCheckedTogether(selected, include, index), include);
  // The header's box with nothing hidden means every file: it ends a prepared changelist instead of growing it.
  const setEveryShownIncluded = (shown: PendingChange[], include: boolean): void => {
    const shownWithMetas = withMetas(shown, pairs.metaOf);
    if (include && changes.length === allChanges.length) includeEverything(workspacePath, shownWithMetas.map((change) => change.path));
    else setIncludedChanges(shownWithMetas, include);
  };
  const toggleIncluded = (toggled: ChangeRow[], include: boolean): void =>
    setIncludedChanges(withMetas(toggled.flatMap(changesUnderRow), pairs.metaOf), include);

  // The changelist's changes checked alone, then the caret after the comment: writing or reading it is the way on.
  const prepareChangelist = (changelist: Changelist | null, mode: CheckinMode): void => {
    // Rendered at once, so the summary holds the comment before the caret goes after it.
    flushSync(() => {
      prepareChangelistCheckin({ workspacePath, changelist, changes: changelistChanges.get(changelist?.name ?? null) ?? NO_CHANGES, index, changelists, clearFilter });
      setCheckinMode(mode);
    });
    summaryRef.current?.focusAtEnd();
  };

  const listedCount = snapshot && allChanges.length;
  const panesState = changesPanesState(listedCount, changes.length);
  useCollapseWithHost(changesDiffs(panesState));
  const listBody =
    panesState === 'reading' ? (
      <ListSkeleton rowHeight={28} />
    ) : panesState === 'nothingPending' ? (
      <div className={styles.nothingListed} />
    ) : panesState === 'noMatches' ? (
      <NoMatches noun="changes" onClear={clearFilter} />
    ) : (
      <HighlightQuery query={query}>
        <ChangesList
          rows={rows}
          levels={levels}
          selection={selection}
          onSelectionChange={(next) => selectAfterLeaving(selection, next, setSelection)}
          shownChecks={shownChecks}
          onToggleIncluded={toggleIncluded}
          onToggleCollapsed={toggleCollapsed}
          onOpen={(change) => openChange(workspacePath, change)}
          onMoveToChangelist={
            grouping === 'changelist' ? (moved, changelist) => void moveToChangelist(workspacePath, changelist, withMetas(moved, pairs.metaOf)) : undefined
          }
          contextMenu={(selected) =>
            pendingChangeMenu(workspacePath, selected, changelists, {
              inclusion: { isIncluded, setIncluded: setIncludedChanges },
              review,
              locks,
              listed: allChanges,
              metaOf: pairs.metaOf,
            })
          }
          changelistMenu={(changelist) =>
            changelistMenu(workspacePath, changelist, {
              changes: changelistChanges.get(changelist?.name ?? null) ?? NO_CHANGES,
              prepare: (mode) => prepareChangelist(changelist, mode),
              changelists,
              clearFilter,
            })
          }
          hasChangelistMenu={(changelist) => changelistHasMenu(changelist, changelistChanges.get(changelist?.name ?? null) ?? NO_CHANGES)}
          review={review}
          locks={locks}
          metaOf={pairs.metaOf}
        />
      </HighlightQuery>
    );

  return (
    <>
      {mergeChanges.length > 0 && (
        <Stowable stowed={diffExpanded}>
          <div className={styles.mergeBanner}>
            <GitMerge size={14} />
            <span>A merge is in progress ({mergeChanges[0]!.mergeInfo}). Check in to complete it, or undo the changes to cancel it.</span>
          </div>
        </Stowable>
      )}
      <RememberedSplitPane
        widthKey={LIST_WIDTH_KEY}
        widthLimits={LIST_WIDTH}
        // Expanded, the list and the check-in stay mounted out of sight: stepping past the last change goes on to the next file.
        stowed={diffExpanded ? 'first' : undefined}
        first={
          find.panel.open ? (
            <div className={styles.listPane}>
              <FindInFilesPane panel={find.panel} />
            </div>
          ) : (
            <div className={styles.listPane}>
              {/* Narrow the list first, then act on what's left: the summary's checkbox and undo sit right above the rows they act on. */}
              <FileTreeFoldingContext.Provider value={folding}>
                <ListToolbar>
                  {filterBar}
                  {review.bar}
                </ListToolbar>
              </FileTreeFoldingContext.Provider>
              <ChangesSummaryBar
                changes={shownRows}
                totalCount={listedCount === undefined ? undefined : listedCount - pairs.pairedCount}
                metaCount={pairs.pairedCount}
                checks={shownChecks}
                onSetIncluded={setEveryShownIncluded}
                onUndo={(selected) => void undoChanges(workspacePath, withMetas(selected, pairs.metaOf))}
                onUndoUnchanged={() => void undoUnchangedCheckouts(workspacePath)}
                checkboxInset={checkboxInset}
              />
              {listBody}
              <LockedByOthersNotice changes={included} locks={locks} />
              {/* Files never checked in don't make a task unfinished: finishing it is offered as on a clean workspace. */}
              {branchName && onlyNeverCheckedIn && (
                <div className={styles.taskSuggestion}>
                  <MergeTaskSuggestion workspacePath={workspacePath} branchName={branchName} quiet />
                </div>
              )}
              {bulkPrivate && (
                <BulkPrivateNotice
                  bulk={bulkPrivate}
                  onExclude={() => setIncludedChanges(bulkPrivate.changes, false)}
                  onIgnoreFolder={(folder) => void addFilterRules(workspacePath, 'ignore', [`/${folder}`])}
                />
              )}
              {checkinAfterUpdate && (
                <CheckinAfterUpdateNotice
                  message={checkinAfterUpdate.message}
                  busy={submit.busy}
                  onCheckin={() => void submit.checkin()}
                  onDismiss={checkinAfterUpdate.dismiss}
                />
              )}
              <CheckinPanel
                summaryRef={summaryRef}
                workspacePath={workspacePath}
                includedCount={included.length}
                hiddenIncludedCount={hiddenIncludedCount}
                listedCount={listedCount}
                upload={upload}
                shelvable={{ count: shelvable.length, upload: shelvableUpload }}
                workingOn={workspace?.selector}
                merging={mergeChanges.length > 0}
                behindCount={behind?.count ?? 0}
                behindDescription={behind && behindDescription(behind)}
                preparedChangelistNote={preparedNote}
                allReviewed={allReviewed}
                recentComments={recentCommentsOffer(settings, repositoryGuid.guid, { unreadable: repositoryGuid.unreadable })}
                onRecentCommentsOpen={() => setRecentCommentsOpened(true)}
                mode={checkinMode}
                onModeChange={setCheckinMode}
                busy={submit.busy}
                onCheckin={submit.checkin}
                onShelve={submit.shelve}
              />
            </div>
          )
        }
        second={
          panesState === 'reading' || panesState === 'noMatches' ? null : panesState === 'nothingPending' ? (
            nothingPending
          ) : (
            <ExpandableDiffContext.Provider value>
              <div ref={diffSlot} className={styles.diffSlot}>
                <ChangeSelectionPane
                  workspacePath={workspacePath}
                  selectedCount={countSelected(selection.selected, changesByKey)}
                  diffChange={focused && diffChange}
                  diffMeta={diffChange && pairs.metaOf(diffChange)}
                  focusedFolder={focusedFolder}
                  fileSteps={fileSteps}
                  anchorKey={selection.anchor}
                  reviewMarks={review.marks}
                  found={find.found}
                />
              </div>
            </ExpandableDiffContext.Provider>
          )
        }
      />
    </>
  );
}

/** "Updated to cs:43 · Check in your 4 changes now?" once the workspace updated past a rejected check-in, and its dismissal. */
function useCheckinAfterUpdate(workspacePath: string, workspace: WorkspaceInfo | undefined, branchName: string | undefined, includedCount: number) {
  const rejectedCheckin = useCheckinAfterUpdateStore((state) => state.rejected[workspacePath]);
  const forget = useCheckinAfterUpdateStore((state) => state.forget);
  const message = checkinAfterUpdateMessage(rejectedCheckin, { branch: branchName, loadedChangeset: workspace?.loadedChangeset ?? undefined }, includedCount);
  return message ? { message, dismiss: () => forget(workspacePath) } : null;
}

/**
 * Ends a prepared changelist once none of its files is pending (`preparedStillPending`), so changes made later are
 * checked as usual; until then `currentChoice` already reads it so.
 */
function useEndPreparedWhenGone(workspacePath: string, snapshot: PendingChangesSnapshot | undefined, prepared: PreparedChangelist | null): void {
  const endPrepared = useCheckinDraftStore((state) => state.endPrepared);
  useEffect(() => {
    if (snapshot && prepared && !preparedStillPending(prepared, snapshot.changes)) endPrepared(workspacePath);
  }, [snapshot, prepared]);
}

/** Checking in completes a pending merge: its comment starts with where the merge comes from, unless one is written. */
function useMergeComment(workspacePath: string, snapshot: PendingChangesSnapshot | undefined): void {
  const setMessage = useCheckinDraftStore((state) => state.setMessage);
  const { data: mergeSource } = useChangeset(snapshot?.mergeLinks[0]?.sourceChangeset ?? null);
  useEffect(() => {
    const draft = checkinDraftOf(workspacePath);
    if (mergeSource && !draft.summary && !draft.description) setMessage(workspacePath, { summary: `Merged from ${mergeSource.branch}` });
  }, [mergeSource?.id]);
}

/** How many of the changes shown are selected: a selection can hold rows the filter now hides, and folders. */
function countSelected(selected: ReadonlySet<string>, shown: ReadonlyMap<string, PendingChange>): number {
  let count = 0;
  for (const key of selected) if (shown.has(key)) count++;
  return count;
}
