import type { WebContents } from 'electron';
import type { IssueTrackersApi } from '@shared/api/issueTrackers';
import { currentCaller } from '../ipc/caller';
import type { IssueTrackers } from '../issueTrackers/IssueTrackers';
import type { ServiceContext } from './ServiceContext';

/** Issue trackers (docs/features/issue-trackers.md): the engine in main (`IssueTrackers`), over the window's API. */
export function createIssueTrackersService({ issueTrackers }: ServiceContext): IssueTrackersApi {
  const endFlowsWithWindow = flowsEndWithTheirWindow(issueTrackers);
  return {
    setup: async () => issueTrackers.setup(),
    signInWithToken: (request) => issueTrackers.signInWithToken(request),
    signInAgain: (request) => issueTrackers.signInAgain(request),
    retrySignIn: (connectionId) => issueTrackers.retrySignIn(connectionId),
    openTokenPage: async (target, choice) => issueTrackers.openTokenPage(target, choice),
    startDeviceSignIn: async (request) => {
      const caller = currentCaller();
      const started = await issueTrackers.startDeviceSignIn(request, caller?.id);
      if (caller && 'flowId' in started) endFlowsWithWindow(caller);
      return started;
    },
    finishDeviceSignIn: (flowId) => issueTrackers.finishDeviceSignIn(flowId),
    cancelDeviceSignIn: async (flowId) => issueTrackers.cancelDeviceSignIn(flowId),
    useConnection: (request) => issueTrackers.useConnection(request),
    addProject: (request) => issueTrackers.addProject(request),
    removeProject: async (repository, project) => issueTrackers.removeProject(repository, project),
    setBranchNames: async (repository, rule) => issueTrackers.setBranchNames(repository, rule),
    readProjects: (repository) => issueTrackers.readProjects(repository),
    disconnect: async (repository) => issueTrackers.disconnect(repository),
    signOut: async (connectionId) => issueTrackers.signOut(connectionId),
    readIssues: (connectionId, keys) => issueTrackers.readIssues(connectionId, keys),
    searchIssues: (repository, search) => issueTrackers.searchIssues(repository, search, currentCaller()?.id),
  };
}

/**
 * The device flows a window started end with it: when it closes, and once its page reloaded or left (`did-navigate`,
 * the main frame's navigation to another document, done), as nothing there waits for them any more. Not as it starts:
 * the page may cancel it (unsaved edits asked about) and stay, still waiting. Each window is watched once; one gone
 * while its flow started ends it at once.
 */
function flowsEndWithTheirWindow(issueTrackers: Pick<IssueTrackers, 'windowClosed'>): (window: WebContents) => void {
  const watched = new WeakSet<WebContents>();
  return (window) => {
    const id = window.id;
    if (window.isDestroyed()) return issueTrackers.windowClosed(id);
    if (watched.has(window)) return;
    watched.add(window);
    window.once('destroyed', () => issueTrackers.windowClosed(id));
    window.on('did-navigate', () => issueTrackers.windowClosed(id));
  };
}
