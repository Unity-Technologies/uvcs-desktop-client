import { ArrowDownToLine, Filter, GitMerge } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import type { RecentCommentsOffer } from '@shared/domain/recentComments';
import { CommentField } from '../../components/commentEditor/CommentField';
import { CommentFocusGroup } from '../../components/commentEditor/CommentFocusGroup';
import { ChangeRequestsContext } from '../../components/commentEditor/changeRequestsContext';
import { DESCRIPTION_PLACEHOLDER } from '../../components/commentEditor/commentPlaceholders';
import type { CommentFieldHandle } from '../../components/commentEditor/commentFieldProps';
import { withSummaryText } from '../../lib/comment';
import { hotkey } from '../../lib/shortcutRegistry';
import { useShortcut } from '../../lib/useShortcut';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { ResizeHandle } from '../../ui/ResizeHandle';
import { canChangeCheckinMode, checkinButtonLabel, checkinButtonTipSub, checkinDisabledReason, type CheckinMode } from './checkinButton';
import { CheckinButtonWording } from './CheckinButtonWording';
import { CheckinModeMenu, describeMode } from './CheckinModeMenu';
import { DescriptionFooter } from './DescriptionFooter';
import { descriptionFooterButtons, descriptionHeightWith, recentCommentsMenuItems } from './descriptionFooterButtons';
import { useBranchChangeRequests } from '../codeReviews/changeRequests/useChangeRequests';
import { changeRequestsBranch, notYetNamed } from '../codeReviews/changeRequests/changeRequests';
import { useCheckinDraftStore, useCheckinMessage } from './checkinDraftStore';
import { runWhileDiffExpanded } from '../../components/diffExpansionStore';
import { usePendingChangesViewStore } from './pendingChangesViewStore';
import { describeUpload, type UploadSummary } from './uploadSummary';
import styles from './CheckinPanel.module.css';

const DESCRIPTION_MIN_HEIGHT = 32;
const DESCRIPTION_MAX_HEIGHT = 360;

interface CheckinPanelProps {
  /** The summary field, for the view to put the caret in. */
  summaryRef: RefObject<CommentFieldHandle | null>;
  /** Whose draft comment the fields show and edit. */
  workspacePath: string;
  /** How many changes the list holds, private ones too (the header counts only what checks in); undefined until read. */
  listedCount: number | undefined;
  /** The checked changes the filter shows, which the button takes. */
  includedCount: number;
  /** The checked changes the filter hides, which wait for it to show them. */
  hiddenIncludedCount: number;
  /** What the included changes upload. */
  upload: UploadSummary;
  /** What a shelve takes of the included changes: private files stay out. */
  shelvable: { count: number; upload: UploadSummary };
  /** What the workspace is loaded from (`checkinButtonLabel` names only a branch). */
  workingOn: WorkspaceSelector | undefined;
  /** A merge is pending: checking in completes it. */
  merging: boolean;
  /** Changesets on the branch the workspace doesn't have: checking in updates first. */
  behindCount: number;
  /** Under the button while behind, e.g. "1 new changeset from Ana on this branch". */
  behindDescription: string | null;
  /** Says which changelist's files alone are checked ("Check in this changelist"): "Changelist ui"; or null. */
  preparedChangelistNote: string | null;
  /** Review mode is on and every included change is reviewed. */
  allReviewed: boolean;
  /** What the Recent comments menu offers (`recentCommentsOffer`). */
  recentComments: RecentCommentsOffer;
  /** The Recent comments menu opened: its repository's GUID is read then, if it wasn't. */
  onRecentCommentsOpen: () => void;
  /** Whether the button checks in or shelves: the caret beside it sets it, and so does a changelist's menu. */
  mode: CheckinMode;
  onModeChange: (mode: CheckinMode) => void;
  busy: boolean;
  onCheckin: () => Promise<void>;
  /** `keep`: the changes stay in the workspace; otherwise they are undone once shelved. */
  onShelve: (keep: boolean) => Promise<boolean>;
}

export function CheckinPanel({
  summaryRef,
  workspacePath,
  listedCount,
  includedCount,
  hiddenIncludedCount,
  upload,
  shelvable,
  workingOn,
  merging,
  behindCount,
  behindDescription,
  preparedChangelistNote,
  allReviewed,
  recentComments,
  onRecentCommentsOpen,
  mode,
  onModeChange: setMode,
  busy,
  onCheckin,
  onShelve,
}: CheckinPanelProps) {
  const [keepShelved, setKeepShelved] = useState(false);
  const descriptionHeight = usePendingChangesViewStore((state) => state.descriptionHeight);
  const setDescriptionHeight = usePendingChangesViewStore((state) => state.setDescriptionHeight);
  const { summary, description } = useCheckinMessage(workspacePath);
  const descriptionRef = useRef<CommentFieldHandle>(null);
  // The field a recent comment picked puts the caret in, once its menu closes.
  const caretAfterPick = useRef<'summary' | 'description' | null>(null);
  const setMessage = useCheckinDraftStore((state) => state.setMessage);
  // The change requests a check-in on the workspace's branch can apply, offered in its comment (`[apply`, their button),
  // read once the pending changes are, so they never hold up the list; the ones the comment names already left out.
  const branchRequests = useBranchChangeRequests(changeRequestsBranch(workingOn, mode), listedCount !== undefined);
  const offered = useMemo(() => notYetNamed(branchRequests.requests, `${summary}\n${description}`), [branchRequests.requests, summary, description]);
  const changeRequests = useMemo(() => ({ ...branchRequests, requests: offered }), [branchRequests, offered]);
  const footerButtons = descriptionFooterButtons({ recentComments: recentComments.offered, changeRequests: offered.length });
  const onMessageChange = (message: { summary?: string; description?: string }): void => setMessage(workspacePath, message);
  const shelving = mode === 'shelve';
  const count = shelving ? shelvable.count : includedCount;
  const disabledReason = checkinDisabledReason(mode, count, includedCount, listedCount, hiddenIncludedCount);
  const canAct = disabledReason === null && !busy;
  const { icon: ModeIcon } = describeMode(mode);
  const uploaded = shelving ? shelvable.upload : upload;
  const label = checkinButtonLabel({
    mode,
    listedCount,
    includedCount: count,
    workingOn,
    uploadBytes: uploaded.bytes,
    merging,
    behindCount,
    allReviewed,
    keepShelved,
    hiddenIncludedCount,
  });
  const updatesFirst = mode === 'checkin' && includedCount > 0 && behindCount > 0 && !merging;

  // A shelve is a detour: once it's done, the panel is back to checking in, and keeping the changes is asked for each time.
  const act = async (): Promise<void> => {
    if (!canAct) return;
    if (mode === 'checkin') await onCheckin();
    else if (await onShelve(keepShelved)) {
      setMode('checkin');
      setKeepShelved(false);
    }
  };
  // Never out of sight behind an expanded diff: it gives the window back first (`runWhileDiffExpanded`).
  useShortcut(hotkey('checkin'), () => runWhileDiffExpanded('checkin', () => void act()), canAct);

  // The panel stays on screen while nothing is pending, where the mode caret is disabled: it goes back to checking in.
  useEffect(() => {
    if (listedCount !== 0) return;
    setMode('checkin');
    setKeepShelved(false);
  }, [listedCount]);

  return (
    <div className={styles.panel}>
      <ResizeHandle size={descriptionHeight} min={DESCRIPTION_MIN_HEIGHT} max={DESCRIPTION_MAX_HEIGHT} onResize={setDescriptionHeight} />
      {/* Focus mode opens the summary and the description together (`focusModeFields('checkin')`). */}
      <ChangeRequestsContext value={changeRequests}>
        <CommentFocusGroup>
          <div className={styles.summaryField}>
            <CommentField
              ref={summaryRef}
              groupField="summary"
              singleLine
              className={styles.summary}
              label={shelving ? 'Shelve summary' : 'Summary'}
              placeholder={shelving ? 'Shelve summary' : 'Summary'}
              value={summary}
              // Pasted lines go on in the description, as the title takes one line.
              onChange={(text) => onMessageChange(withSummaryText({ summary, description }, text))}
              onEnter={() => descriptionRef.current?.focus()}
            />
          </div>
          <CommentField
            ref={descriptionRef}
            groupField="description"
            className={styles.description}
            label="Description"
            placeholder={DESCRIPTION_PLACEHOLDER}
            style={{ height: descriptionHeightWith(descriptionHeight, footerButtons) }}
            value={description}
            onChange={(text) => onMessageChange({ description: text })}
            footer={
              <DescriptionFooter
                buttons={footerButtons}
                recentComments={recentCommentsMenuItems(recentComments)}
                onRecentCommentsOpen={onRecentCommentsOpen}
                onRecentComment={(pick) => {
                  onMessageChange(pick.parts);
                  caretAfterPick.current = pick.caretIn;
                }}
                // The caret goes to the text picked, not back to the button.
                onRecentMenuClosed={(event) => {
                  const field = caretAfterPick.current;
                  caretAfterPick.current = null;
                  if (!field) return;
                  event.preventDefault();
                  (field === 'summary' ? summaryRef : descriptionRef).current?.focusAtEnd();
                }}
                onChangeRequests={() => descriptionRef.current?.openChangeRequests()}
              />
            }
          />
        </CommentFocusGroup>
      </ChangeRequestsContext>
      {shelving && (
        <div className={styles.keep} data-tip="Shelve a copy and keep working on the changes, instead of putting them aside">
          <Checkbox checked={keepShelved} onChange={setKeepShelved} label="Keep the changes here" />
        </div>
      )}
      <div className={styles.actions}>
        {/* aria-disabled rather than disabled, so hovering still shows the tooltip saying why. */}
        <Button
          variant="primary"
          className={styles.act}
          icon={merging && mode === 'checkin' ? <GitMerge size={14} /> : updatesFirst ? <ArrowDownToLine size={14} /> : <ModeIcon size={14} />}
          aria-disabled={!canAct}
          data-tip={disabledReason ?? label.tip}
          data-tip-sub={canAct ? checkinButtonTipSub(label.hiddenNote, describeUpload(uploaded)) : undefined}
          data-tip-shortcut={canAct ? hotkey('checkin') : undefined}
          loading={busy}
          onClick={() => void act()}
        >
          <CheckinButtonWording forms={label.forms} />
          {label.hiddenNote !== null && <Filter size={12} className={styles.hiddenByFilter} aria-hidden />}
        </Button>
        <CheckinModeMenu mode={mode} disabled={!canChangeCheckinMode(listedCount, busy)} onChange={setMode} />
      </div>
      {updatesFirst && behindDescription && <div className={styles.behind}>{behindDescription}</div>}
      {preparedChangelistNote !== null && (
        <div className={styles.prepared} data-tip="Only its files are checked, until they are checked in or shelved">
          {preparedChangelistNote}
        </div>
      )}
    </div>
  );
}
