import { AlertTriangle, ArrowDownToLine, Eye } from 'lucide-react';
import { useMemo, type ReactNode, type Ref } from 'react';
import type { MergeOperation, MergePlan } from '@shared/domain/merge';
import { shortBranchName } from '@shared/domain/specs';
import { usePageShown } from '../../app/navigation/pageShown';
import { updateWorkspace } from '../../app/shell/workspaceOperations';
import { CommentField } from '../../components/commentEditor/CommentField';
import { oneLineText } from '../../components/commentEditor/commentFieldText';
import { useWorkspacePath } from '../../app/workspace/useWorkspace';
import { hotkey } from '../../lib/shortcutRegistry';
import { pluralizeAtLeast } from '../../lib/text';
import { useShortcut } from '../../lib/useShortcut';
import { Button } from '../../ui/Button';
import { Kbd } from '../../ui/Kbd';
import { useKnownIncomingSummary } from '../incoming/useKnownIncomingSummary';
import { MergeContributors } from './MergeContributors';
import { mergeTitle, type MergeLabels } from './mergeDescription';
import { MergeHeading } from './MergeHeading';
import styles from './MergeHeader.module.css';

interface MergeHeaderProps {
  request: MergeOperation;
  /** Undefined while it's calculated: the header shows what the request names, its button disabled. */
  plan: MergePlan | undefined;
  labels: MergeLabels;
  /** Where the merge stands in a few words, e.g. "2 conflicts to decide". */
  progress: string;
  /** What the plan holds and where its conflicts stand, e.g. "598 changes to apply · 2 conflicts: …". */
  summary: string;
  intoServerBranch: boolean;
  comment: string;
  onCommentChange: (comment: string) => void;
  canMerge: boolean;
  merging: boolean;
  onMerge: () => void;
  /**
   * Resolving the files one by one in a merge tool: the offer, the primary action while it shows, or the run under
   * way, which takes the status's place.
   */
  run?: { control: ReactNode; running: boolean };
  /**
   * How the merge is calculated and who contributes to its conflicting files (`MergeOptionsMenu`), after the run control: that
   * one comes and goes, and the options' popover, anchored to its button, would jump with it.
   */
  mergeOptions?: ReactNode;
  /** What else the merge does once it's in, under the comment (finishing a task: `TaskMergeOptions`). */
  options?: ReactNode;
  /** Another way to the same end, before the merge button (a task's conflicts: `ResolveInWorkspaceMenu`). */
  alternative?: ReactNode;
  mergeButtonRef?: Ref<HTMLButtonElement>;
}

export function MergeHeader({
  request,
  plan,
  labels,
  progress,
  summary,
  intoServerBranch,
  comment,
  onCommentChange,
  canMerge,
  merging,
  onMerge,
  run,
  mergeOptions,
  options,
  alternative,
  mergeButtonRef,
}: MergeHeaderProps) {
  const shown = usePageShown();
  useShortcut(hotkey('merge'), onMerge, canMerge && shown);
  // Stable while the request is, so the title is fitted again only when it changes or its room does.
  const title = useMemo(() => mergeTitle(request, labels.destination), [request, labels.destination]);

  // The page's final action, so it keeps its primary look, faded until every conflict is decided; it steps back while
  // resolving them one by one is the way forward.
  const mergeButton = (
    <Button ref={mergeButtonRef} variant={run?.control && !canMerge ? 'secondary' : 'primary'} disabled={!canMerge} loading={merging} onClick={onMerge}>
      {/* The title names the whole destination; the button keeps its leaf, leaving room for the rest of the row. */}
      {intoServerBranch ? `Merge into ${shortBranchName(labels.destination)}` : 'Complete merge'}
      <Kbd keys={hotkey('merge')} />
    </Button>
  );

  return (
    <header className={styles.header}>
      <div className={styles.row}>
        <span className={styles.preview} data-tip={intoServerBranch ? 'Nothing is created until you merge' : 'Nothing is written until you complete the merge'}>
          <Eye size={12} />
          Preview
        </span>
        <MergeHeading title={title} />
        {plan?.contributors && (
          <span className={styles.contributors}>
            <MergeContributors contributors={plan.contributors} labels={labels} />
          </span>
        )}
        {!run?.running && (
          <span className={styles.status} data-tip={summary}>
            {progress}
          </span>
        )}
        {run?.control}
        {mergeOptions}
        {!intoServerBranch && mergeButton}
      </div>

      {intoServerBranch && (
        <div className={styles.row}>
          <CommentField
            singleLine
            className={styles.comment}
            value={comment}
            // One line, as the field it replaced: pasted lines join. ⌘↵ merges (`hotkey('merge')`).
            onChange={(text) => onCommentChange(oneLineText(text))}
            placeholder="Changeset comment"
            label="Changeset comment"
            // Written once the plan is in: the session starts it from the plan's default comment.
            disabled={!plan}
          />
          <div className={styles.spacer} />
          {alternative}
          {mergeButton}
        </div>
      )}
      {intoServerBranch && options}

      {!intoServerBranch && <BehindHeadNotice />}
      {plan?.warnings.map((warning) => (
        <div key={warning} className={styles.notice}>
          <AlertTriangle size={13} />
          {warning}
        </div>
      ))}
    </header>
  );
}

/** Merging into an outdated workspace works, but checking in the result will need an update first. */
function BehindHeadNotice() {
  const workspacePath = useWorkspacePath();
  const incoming = useKnownIncomingSummary();
  if (!incoming?.branch || 'partial' in incoming || 'nothingDownloaded' in incoming || !incoming.changesetCount) return null;

  return (
    <div className={styles.notice}>
      <ArrowDownToLine size={13} />
      Your workspace is {pluralizeAtLeast(incoming.changesetCount, incoming.countCapped, 'changeset')} behind {incoming.branch}. Update first
      to merge into the latest version.
      <Button size="small" onClick={() => void updateWorkspace(workspacePath)}>
        Update
      </Button>
    </div>
  );
}
