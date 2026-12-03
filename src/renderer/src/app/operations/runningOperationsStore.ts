import { create } from 'zustand';
import type { OperationProgress } from '@shared/domain/operation';
import { nextProgressBar, SWEEP, type ProgressBarState } from './progressBar';

/** Operations that change which revisions the workspace has loaded. Only one of them runs at a time per workspace. */
export type WorkspaceChangingOperation = 'update' | 'switch';

export interface RunningOperation {
  id: string;
  workspacePath: string;
  kind?: WorkspaceChangingOperation;
  /** e.g. "Updating workspace" or "Switching to /main/task". */
  title: string;
  /** The latest progress reported, null until the first one. */
  progress: OperationProgress | null;
  /** How the progress bar moves, worked out once per report so every view of the operation glides the same way. */
  bar: ProgressBarState;
}

interface RunningOperationsStore {
  operations: RunningOperation[];
  /**
   * When the last update or switch on each workspace ended (`Date.now()`, as a query's `dataUpdatedAt`): what reads
   * the workspace afterwards tell a read from before it (`infoPredatesRewrite`).
   */
  rewritesEndedAt: Record<string, number>;
  start: (operation: Pick<RunningOperation, 'id' | 'workspacePath' | 'kind' | 'title'>) => void;
  report: (id: string, progress: OperationProgress) => void;
  finish: (id: string, endedAt?: number) => void;
}

/** The long operations in flight, so the UI can show them and refuse to start a conflicting one. */
export const useRunningOperationsStore = create<RunningOperationsStore>((set) => ({
  operations: [],
  rewritesEndedAt: {},
  start: (operation) => set((state) => ({ operations: [...state.operations, { ...operation, progress: null, bar: SWEEP }] })),
  report: (id, progress) =>
    set((state) => ({
      operations: state.operations.map((operation) =>
        operation.id === id ? { ...operation, progress, bar: nextProgressBar(operation.bar, progress, performance.now()) } : operation,
      ),
    })),
  finish: (id, endedAt = Date.now()) =>
    set((state) => {
      const ended = state.operations.find((operation) => operation.id === id);
      const operations = state.operations.filter((operation) => operation.id !== id);
      if (!ended?.kind) return { operations };
      return { operations, rewritesEndedAt: { ...state.rewritesEndedAt, [ended.workspacePath]: endedAt } };
    }),
}));

/** The oldest operation running on the workspace, if any. */
export function useRunningOperation(workspacePath: string): RunningOperation | undefined {
  return useRunningOperationsStore((state) => state.operations.find((operation) => operation.workspacePath === workspacePath));
}

/**
 * The oldest operation running on the workspace while it's an update or a switch, as `useRunningOperation`: views that
 * show only that one don't render again for every progress report of any other.
 */
export function useRunningOperationOfKind(workspacePath: string, kind: WorkspaceChangingOperation): RunningOperation | undefined {
  return useRunningOperationsStore((state) => runningOperationOfKind(state.operations, workspacePath, kind));
}

export function runningOperationOfKind(operations: RunningOperation[], workspacePath: string, kind: WorkspaceChangingOperation): RunningOperation | undefined {
  const running = operations.find((operation) => operation.workspacePath === workspacePath);
  return running?.kind === kind ? running : undefined;
}

/**
 * What keeps an operation from starting on the workspace: for an update or a switch, any other operation on it; for
 * anything else (a checkin, a shelve, a merge), an update or a switch rewriting its files meanwhile.
 */
export function blockingOperation(operations: RunningOperation[], workspacePath: string, changesLoadedRevisions: boolean): RunningOperation | undefined {
  return operations.find((operation) => operation.workspacePath === workspacePath && (changesLoadedRevisions || operation.kind !== undefined));
}

export function operationById(id: string): RunningOperation | undefined {
  return useRunningOperationsStore.getState().operations.find((operation) => operation.id === id);
}

/** The operation while it runs; undefined once it's done. */
export function useOperation(id: string | undefined): RunningOperation | undefined {
  return useRunningOperationsStore((state) => state.operations.find((operation) => operation.id === id));
}
