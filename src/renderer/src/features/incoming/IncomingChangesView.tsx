import { AlertCircle, ArrowDownToLine, CheckCircle2, GitBranch, RefreshCw } from 'lucide-react';
import { invalidateWorkspace } from '../../app/queryClient';
import { updateUnlessUpToDate } from '../../app/shell/workspaceOperations';
import { useWorkspacePath } from '../../app/workspace/useWorkspace';
import { branchLabel } from '../../lib/branchLabels';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { ViewHeader } from '../../ui/ViewHeader';
import { IncomingChangesetsReading } from './IncomingChangesetsReading';
import { IncomingPanes } from './IncomingPanes';
import { IncomingSession } from './IncomingSession';
import { PartialIncomingSession } from './PartialIncomingSession';
import { incomingDiffs, incomingHeaderSubtitle, incomingViewState } from './incomingViewState';
import { useCollapseWithHost } from '../../components/diffExpansionStore';
import { useIncomingChanges } from './useIncomingChanges';
import { useIncomingCheckWaits, useIncomingSummary } from './useIncomingSummary';
import { NOTHING_DOWNLOADED_TITLE, nothingDownloadedDetail } from './nothingDownloaded';
import styles from './IncomingChangesView.module.css';

export function IncomingChangesView() {
  const workspacePath = useWorkspacePath();
  const { data: incoming, isPending, isFetching, error } = useIncomingChanges();
  const { data: checked } = useIncomingSummary();
  const checkWaits = useIncomingCheckWaits();

  // The session says how many came in, as its list knows them (`incomingSubtitle`); before, only the branch.
  // A check that failed after one that answered says so first, beside what that one read, which the view keeps: a long
  // branch name gives way before it.
  const headerSaying = (words: string | undefined) => {
    const subtitle = incomingHeaderSubtitle(incoming, words, error !== null);
    return (
      <ViewHeader
        title="Incoming"
        subtitle={
          subtitle && (
            <>
              {subtitle.refreshFailed && (
                <span className={styles.refreshFailed} data-tip={error?.message}>
                  <AlertCircle size={12} /> Couldn't check again
                </span>
              )}
              {subtitle.branchWords && <span data-tip={subtitle.branchWords.branch}>{subtitle.branchWords.words}</span>}
            </>
          )
        }
        actions={<IconButton icon={<RefreshCw size={14} />} label="Refresh" loading={isFetching} onClick={() => void invalidateWorkspace(workspacePath)} />}
      />
    );
  };
  const header = headerSaying(incoming?.branch ? branchLabel(incoming.branch) : undefined);

  // The panes keep their layout while reading. Up to date, with no update to list, not being on a branch, or failing
  // with nothing read, takes the body.
  const state = incomingViewState(incoming, isPending, error !== null, { summary: checked, waits: checkWaits });
  useCollapseWithHost(incomingDiffs(state.kind));
  if (state.kind === 'reading') {
    return (
      <>
        {header}
        <IncomingPanes
          list={<IncomingChangesetsReading />}
          detail={null}
        />
      </>
    );
  }
  if (state.kind === 'failed') return <>{header}<EmptyState title="Couldn't check for incoming changes" description={error?.message} /></>;

  if (state.kind === 'notOnBranch') {
    return (
      <>
        {header}
        <EmptyState icon={<GitBranch size={22} />} title="Not on a branch" description="The workspace is loaded from a fixed point in history, so nothing new comes in." />
      </>
    );
  }

  if (state.kind === 'downloading') {
    return (
      <>
        {header}
        <EmptyState icon={<ArrowDownToLine size={22} />} title="Downloading your files" />
      </>
    );
  }

  if (state.kind === 'nothingDownloaded') {
    return (
      <>
        {header}
        <EmptyState
          icon={<ArrowDownToLine size={22} />}
          title={NOTHING_DOWNLOADED_TITLE}
          description={nothingDownloadedDetail(state.branch)}
          action={
            <Button variant="primary" icon={<ArrowDownToLine size={14} />} onClick={() => void updateUnlessUpToDate(workspacePath)}>
              Update
            </Button>
          }
        />
      </>
    );
  }

  if (state.kind === 'upToDate') {
    return (
      <>
        {header}
        <EmptyState icon={<CheckCircle2 size={22} />} title="You're up to date" />
      </>
    );
  }

  if (state.kind === 'partial') return <PartialIncomingSession key={state.incoming.headChangeset} workspacePath={workspacePath} incoming={state.incoming} header={headerSaying} />;
  return <IncomingSession key={state.incoming.headChangeset} workspacePath={workspacePath} incoming={state.incoming} header={headerSaying} />;
}
