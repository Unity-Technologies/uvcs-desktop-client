import { selectorSpec } from '@shared/domain/specs';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import { ArrowDownToLine, Check, GitCommitVertical, TerminalSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { PathLabel } from '../../components/PathLabel';
import { SELECTOR_ICONS, SELECTOR_KIND_LABELS, workingObjectName } from '../../components/workingObject';
import { useKnownIncomingSummary } from '../../features/incoming/useKnownIncomingSummary';
import { hotkey } from '../../lib/shortcutRegistry';
import { copyToClipboard } from '../../ui/copyToClipboard';
import { ProgressRing } from '../../ui/ProgressRing';
import { navigation } from '../navigation/navigationStore';
import { describeMeasures, describeProgress } from '../operations/describeProgress';
import { ringValue } from '../operations/progressBar';
import { useRunningOperation, type RunningOperation } from '../operations/runningOperationsStore';
import { usePlace, useWorkspaceInfo, useWorkspacePath } from '../workspace/useWorkspace';
import { CommandHint } from './CommandHint';
import { ranInPlace } from './commandLogScope';
import { useCommandLogStore } from './commandLogStore';
import { StatusBarVersion } from './StatusBarVersion';
import { StatusBarZoom } from './StatusBarZoom';
import { isUnseenFailure } from './unseenFailure';
import { workspaceContext, type LoadedChangeset, type SyncState } from './workspaceContext';
import styles from './StatusBar.module.css';

/**
 * A quiet line at the bottom. On the left, what is running or whether the branch moved on (`activity`). On the right,
 * the command log, where the place is (`where`), the app's version (`StatusBarVersion`), and last the zoom when it
 * isn't 100% (`StatusBarZoom`), in the corner where it is seen. The last `cm` command of the place is only a faint
 * hint, shown on hover and while something runs; a failed one leaves a red dot until the log (which the hint opens)
 * has been looked at, unless the operation that ran it dealt with it. A repository explored without a workspace has
 * neither: nothing runs on it, and it is nowhere in particular.
 */
export function StatusBar({ activity, where, busy = false }: { activity?: ReactNode; where?: ReactNode; busy?: boolean }) {
  const place = usePlace();
  const lastCommand = useCommandLogStore((state) => state.entries.findLast((entry) => ranInPlace(entry, place)));
  const failure = useCommandLogStore((state) =>
    state.open ? undefined : state.entries.findLast((entry) => isUnseenFailure(entry, state.seenUpTo, state.handledIds) && ranInPlace(entry, place)),
  );
  const toggleCommandLog = useCommandLogStore((state) => state.toggle);
  const hint = failure ?? lastCommand;

  return (
    <footer className={styles.statusBar} data-busy={busy}>
      <div className={styles.context}>{activity}</div>
      <button
        className={styles.log}
        data-failed={Boolean(failure)}
        onClick={toggleCommandLog}
        data-tip={failure ? 'A command failed: show the command log' : 'Show the command log'}
        data-tip-shortcut={hotkey('commandLog')}
        aria-label="Command log"
      >
        {hint && <CommandHint entry={hint} />}
        <span className={styles.logIcon}>
          <TerminalSquare size={12} />
          {failure && <span className={styles.failedDot} />}
        </span>
      </button>
      {where}
      <StatusBarVersion />
      <StatusBarZoom />
    </footer>
  );
}

/**
 * A workspace's status bar: what runs on it or whether its branch moved on, and where it is: its branch (or label, or
 * shelve) and the loaded changeset's number (none on a shelve, which is no changeset).
 */
export function WorkspaceStatusBar() {
  const workspacePath = useWorkspacePath();
  const { data: info } = useWorkspaceInfo();
  const summary = useKnownIncomingSummary();
  const running = useRunningOperation(workspacePath);
  const context = info && workspaceContext(info, summary);

  return (
    <StatusBar
      busy={Boolean(running)}
      activity={running ? <RunningActivity operation={running} /> : context?.sync && <SyncItem sync={context.sync} />}
      where={
        context &&
        info && (
          <div className={styles.where}>
            {info.selector.kind !== 'changeset' && <WorkingObjectItem selector={info.selector} repository={context.repository} />}
            {context.changeset && <ChangesetItem changeset={context.changeset} repository={context.repository} />}
          </div>
        )
      }
    />
  );
}

/** Past this a branch drops parent branches from its middle, as the top bar's does: 280px with its icon. */
const WORKING_OBJECT_MAX_WIDTH = 255;

/** The branch, label or shelve the workspace is on, led by its icon; a long branch keeps its leaf. Click copies its spec. */
function WorkingObjectItem({ selector, repository }: { selector: WorkspaceSelector; repository: string }) {
  const SelectorIcon = SELECTOR_ICONS[selector.kind];
  const kind = SELECTOR_KIND_LABELS[selector.kind];
  const objectSpec = selectorSpec(selector);
  return (
    <button
      className={`${styles.item} ${styles.workingObject}`}
      onClick={() => copyToClipboard(objectSpec, `${kind} spec`)}
      data-tip={`${kind} ${workingObjectName(selector)}`}
      data-tip-sub={`${repository} · Click to copy ${objectSpec}`}
    >
      <SelectorIcon size={12} className={styles.icon} />
      <PathLabel path={workingObjectName(selector)} fitContent maxWidth={WORKING_OBJECT_MAX_WIDTH} tooltip={false} />
    </button>
  );
}

/** The loaded changeset's number. Click copies its spec. */
function ChangesetItem({ changeset, repository }: { changeset: LoadedChangeset; repository: string }) {
  return (
    <button
      className={styles.item}
      onClick={() => copyToClipboard(changeset.spec, 'Changeset spec')}
      data-tip={changeset.description}
      data-tip-sub={`${repository} · Click to copy ${changeset.spec}`}
    >
      <GitCommitVertical size={12} className={styles.icon} />
      <span className={styles.changeset}>{changeset.id}</span>
    </button>
  );
}

/** "Up to date", quietly; changesets to come in, or files not downloaded yet, lead to Incoming. */
function SyncItem({ sync }: { sync: SyncState }) {
  if (sync.kind === 'upToDate') {
    return (
      <span className={styles.item} data-tip={sync.tip}>
        <Check size={12} className={styles.upToDate} />
        {sync.label}
      </span>
    );
  }
  return (
    <button className={`${styles.item} ${styles.incoming}`} onClick={() => navigation.goToView('incoming')} data-tip={sync.tip}>
      <ArrowDownToLine size={12} />
      {sync.label}
    </button>
  );
}

/**
 * The running operation in a line: a ring filling with the bar, the title, then the percentage (fixed width) and the
 * stage; the bytes it has no room for go in the tooltip, with the files.
 */
function RunningActivity({ operation }: { operation: RunningOperation }) {
  const { bar, progress } = operation;
  const text = describeProgress(progress);
  return (
    <span className={`${styles.item} ${styles.running}`} role="status" data-tip={describeMeasures(text) ?? undefined}>
      <ProgressRing value={ringValue(bar)} size={12} />
      <span className={styles.activity}>{operation.title}</span>
      <span className={styles.percent}>{bar.mode === 'sweep' ? null : text.percent}</span>
      <span className={styles.detail}>{text.stage}</span>
    </span>
  );
}
