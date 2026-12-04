// First: when the app's own code started, for the start-up record; it imports nothing (`appCodeStarted`).
import './startup/appCodeStarted';
// Then: errors nothing else catches are the app's to report from here on, never Electron's native dialog.
import './errors/installUnexpectedErrorHandlers';
// Second: the start-up record's clock, which marks when the app's own code started (`launchTimeline`).
import { followLaunch, launchTimeline } from './startup/launchTimeline';
import { release } from 'node:os';
import { join } from 'node:path';
import { app, BrowserWindow } from 'electron';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { BranchNamesCache } from './cm/BranchNamesCache';
import { cmBranchNameReads } from './cm/branchNames';
import { listRepositories } from './cm/listRepositories';
import { repositoryIdOf } from './cm/repositoryIdOf';
import { RepositoryGuids } from './cm/RepositoryGuids';
import { UnityOrganizationIds } from './cm/UnityOrganizationIds';
import { OrganizationRenames } from './settings/OrganizationRenames';
import { CmClient } from './cm/CmClient';
import { cmSetupIconProgress } from './cmRuntime/cmSetupIconProgress';
import { createCmRuntime } from './cmRuntime/createCmRuntime';
import { warnOnOrganizationIds } from './cm/organizationIds';
import { warnOnRepeatedServerCommands } from './cm/repeatedCommands';
import { findWorkspaceRoot } from './cm/workspaceRoot';
import { logAppHealth } from './diagnostics/appHealth';
import { appLog } from './diagnostics/appLog';
import { commandText, startedText } from './diagnostics/logRecords';
import { launchKindOf } from './diagnostics/startupRecord';
import { apiMethods } from './ipc/apiMethods';
import { EarlyCalls } from './ipc/EarlyCalls';
import { registerApi } from './ipc/registerApi';
import { currentCaller } from './ipc/caller';
import { sendEvent, sendEventTo } from './ipc/sendEvent';
import { DiffReviewStore } from './review/DiffReviewStore';
import { ReviewStore } from './review/ReviewStore';
import { RevisionCat } from './files/RevisionCat';
import { removeLeftOverTempDirectories } from './files/tempFile';
import { WorkspaceCopies } from './files/WorkspaceCopies';
import { createIssueTrackers } from './issueTrackers/createIssueTrackers';
import { trackerLogEntry } from './issueTrackers/trackerLogEntry';
import { createServices } from './services/createServices';
import { RepositoryPathSearch } from './files/RepositoryPathSearch';
import { RepositoryTrees } from './unity/RepositoryTrees';
import { RevisionDownloads } from './unity/RevisionDownloads';
import { WindowDownloads } from './services/WindowDownloads';
import { startMatchWorker } from './findInFiles/startMatchWorker';
import { WorkerLineMatcher } from './findInFiles/WorkerLineMatcher';
import { CommandLogRelay } from './startup/commandLogRelay';
import { openFirstWindow, readFirstScreenAhead, type FirstScreenRead } from './startup/firstWindow';
import { handleLaunchRequests, isTheRunningApp, launchNamesAFolder } from './startup/launchRequests';
import { receiveLinks, registerAsLinkHandler } from './startup/linkRequests';
import type { LinkRequests } from './links/LinkRequests';
import { trackOperations } from './startup/operationTracking';
import { KEEP_COVERED_WINDOWS_DRAWING, windowsStayInBackground } from './window/backgroundWindows';
import { ignoreOwnCommandWrites } from './startup/ownWrites';
import { handleQuitting, Quitting } from './startup/quitting';
import { openSettings, sendSettingsChanges } from './startup/settings';
import { trackSignIns } from './startup/signIns';
import { isShown, watchShownWorkspaces } from './startup/workspaceWatching';
import { createAppUpdates } from './update/createAppUpdates';
import { DEVELOPMENT_DOCK_ICON } from './window/appIcon';
import { appMenuInstaller, installDockMenu } from './window/appMenu';
import { askToCloseWhenDone } from './window/askToCloseWhenDone';
import { askToQuitWhenDone } from './window/askToQuitWhenDone';
import { ClosingWithWrites } from './window/closingWithWrites';
import { followAppTheme } from './window/followAppTheme';
import { HandedOverDiffs } from './window/HandedOverDiffs';
import { showProgressOnAppIcon } from './window/showProgressOnAppIcon';
import { WindowWrites } from './window/WindowWrites';
import { WorkspaceWindows } from './window/WorkspaceWindows';
import { cmHeaderReaders, WorkspaceHeaders } from './workspace/WorkspaceHeaders';
import { WorkspaceServers } from './workspace/WorkspaceServers';
import { readWorkspaceGuid } from './workspace/workspaceIdentity';
import { tellingRepositoryChanges } from './workspace/repositoryChanges';
import { readWorkspaceOrigin } from './cm/workspaceStatus';

const userData = app.getPath('userData');
const { settings, firstRun } = openSettings(userData);
launchTimeline.settingsOpened(firstRun);
// Which `cm` runs, and the app's own set up when it isn't there yet (docs/features/cm-runtime.md).
const cmRuntime = createCmRuntime({
  settings,
  prunes: app.isPackaged,
  relocated: (change) => {
    // What the first window was read ahead from is the `cm` before.
    early.dropAll();
    cm.relocate(change);
  },
  holdCm: () => cm.hold(),
  logCommand: (entry) => cm.logEntry(entry),
  statusChanged: (status) => {
    sendEvent('cmRuntimeChanged', status);
    appIcon.cmSetupReported(cmSetupIconProgress(status));
  },
});
// Commands of a repository explored without a workspace run here, where none can be read by mistake (`outsideWorkspaces`).
const cm = new CmClient(() => cmRuntime.cmPath(), join(userData, 'outside-workspaces'));
// What a workspace is loaded from, shared by the reads that follow one another as a window opens it; each one's server
// remembered as it's read, for the sign-in gate.
const workspaceServers = new WorkspaceServers((directory) => readWorkspaceOrigin(cm, directory));
// Branch names by id, which code reviews name their branches by (`BranchNamesCache`), kept while a window shows the
// workspace.
const branchNames = new BranchNamesCache(
  cmBranchNameReads(cm),
  Date.now,
  // A repository's names are kept while a window explores it (`windows.explores`); its last window lets them go.
  (place) => (place.kind === 'workspace' ? isShown(watchers, place.workspacePath) : windows.explores(place.repository)),
);
// A workspace read on another repository than before lets its branch names go: ids are per repository.
const headers = new WorkspaceHeaders(
  tellingRepositoryChanges(workspaceServers.remembering(cmHeaderReaders(cm)), (workspacePath) => branchNames.forget(workspacePlace(workspacePath))),
);
// One sign-in state per server: from here on, no command goes to a server that needs a sign-in.
const signIns = trackSignIns(cm, workspaceServers, (sessions) => sendEvent('serverSessionsChanged', sessions));
const watchers = watchShownWorkspaces({
  cm,
  headers,
  branchNames,
  log: (text) => {
    console.warn(text);
    appLog.write(text);
  },
});
// Every listing of a server's repositories, which teaches the GUIDs their settings are kept by (`RepositoryGuids`).
const repositoryGuids = new RepositoryGuids({ list: (server) => listRepositories(cm, server), idOf: (spec, server) => repositoryIdOf(cm, spec, server) });
// What a Unity organization keeps follows it to its new name when its owners rename it (`OrganizationRenames`).
const organizationRenames = new OrganizationRenames(settings, new UnityOrganizationIds(cm));
const workspaceCopies = new WorkspaceCopies({ cm });
watchers.listen({ changed: (workspacePath, change) => workspaceCopies.forgetChanged(workspacePath, change), unwatched: (workspacePath) => workspaceCopies.forgetListings(workspacePath) });
const revisionCat = new RevisionCat({ cm });
const revisionDownloads = new RevisionDownloads({ cm, copies: workspaceCopies });
const windowDownloads = new WindowDownloads(revisionDownloads);
const lineMatcher = new WorkerLineMatcher({
  startWorker: startMatchWorker,
  log: (text) => {
    console.error(text);
    appLog.write(text);
  },
});
const repositoryTrees = new RepositoryTrees({ cm, downloads: revisionDownloads });
const repositoryPaths = new RepositoryPathSearch(cm);
const appIcon = showProgressOnAppIcon();
const windowWrites = new WindowWrites();
const operations = trackOperations(watchers, appIcon, windowWrites);
const updates = createAppUpdates({
  writesRunning: () => operations.writesRunning(),
  writesFinished: () => operations.writesFinished(),
  beforeRestart: () => quitting.restartToInstall(),
}, cmRuntime);
const windows = new WorkspaceWindows({
  settings,
  workspaceOf: (viewer) => watchers.workspaceOf(viewer),
  onWindowsChanged: () => app.isReady() && installMenuBar(),
  cmSetup: () => cmRuntime.setupRunning(),
  onClosed: (viewer) => watchers.release(viewer),
  onRepositoryLeft: (repository) => {
    branchNames.forget(repositoryPlace(repository));
    repositoryPaths.forget(repository);
  },
  onLastWindowClosing: () => quitting.lastWindowClosing(),
  onCloseRequested: (windowId, event) => closing.closeRequested(windowId, event),
  closeLeftBehind: (windowId) => closing.closeLeftBehind(windowId),
  repositoryGuids,
});
const closing = new ClosingWithWrites({
  quitting: () => quitting.started(),
  writesRunningIn: (windowId) => windowWrites.runningIn(windows.closingWith(windowId)),
  writesFinishedIn: (windowId) => windowWrites.finishedIn(() => windows.closingWith(windowId)),
  askToCloseWhenDone,
  kept: (windowId) => appIcon.windowKept(windowId),
  close: (windowId) => BrowserWindow.fromId(windowId)?.close(),
});
const installMenuBar = appMenuInstaller(windows, updates, appLog.file, cmRuntime, settings);
const quitting = new Quitting({
  writesRunning: () => operations.writesRunning(),
  writesFinished: () => operations.writesFinished(),
  askToQuitWhenDone,
  hasWindows: () => windows.all().length > 0,
  quitsWithLastWindow: process.platform !== 'darwin',
  saveSession: (options) => windows.saveSession(options),
  quit: () => app.quit(),
});

// Every command `cm` runs is logged and watched from here on, as the first screen's reads start before Electron is
// ready. A window sees the commands its own calls ran (commands run outside any call go to every window).
// A page window has no command log: what it runs shows in its workspace window's.
const commandLog = new CommandLogRelay((entry) => {
  const caller = currentCaller();
  if (caller) sendEventTo(windows.commandLogOf(caller), 'commandLogged', entry);
  else sendEvent('commandLogged', entry);
});
cm.onCommandLogged((entry) => commandLog.logged(entry));
// And to the log file, which outlives the windows' command logs (ARCHITECTURE.md "The log file").
cm.onCommandLogged((entry) => appLog.write(commandText(entry)));
if (!app.isPackaged) warnOnRepeatedServerCommands(cm);
if (!app.isPackaged) warnOnOrganizationIds(cm);
ignoreOwnCommandWrites(cm, watchers, headers);
const issueTrackers = createIssueTrackers({
  userData,
  logRequest: (request) => cm.logEntry(trackerLogEntry(request)),
  changed: (setup) => sendEvent('issueTrackersChanged', setup),
  development: !app.isPackaged,
  env: process.env,
});
const api = createServices({
  cm,
  operations,
  reviews: new ReviewStore(join(userData, 'review-snapshots'), (workspacePath) => readWorkspaceGuid(headers, workspacePath)),
  diffReviews: new DiffReviewStore(join(userData, 'review-snapshots', 'diffs')),
  settings,
  watchers,
  windows,
  handedOverDiffs: new HandedOverDiffs(),
  headers,
  updates,
  cmRuntime,
  workspaceCopies,
  revisionCat,
  revisionDownloads,
  windowDownloads,
  lineMatcher,
  repositoryTrees,
  repositoryPaths,
  branchNames,
  repositoryGuids,
  organizationRenames,
  issueTrackers,
  diagnosticLog: appLog,
  signIns,
  startup: launchTimeline,
});
// The start-up record times each call read ahead, and whether the page took its answer.
const early = new EarlyCalls(apiMethods(api), { watch: launchTimeline });

function start(launched: Promise<void>, readAhead: FirstScreenRead, links: LinkRequests): void {
  if (!app.isPackaged) app.dock?.setIcon(DEVELOPMENT_DOCK_ICON);
  sendSettingsChanges(settings, (changed) => sendEvent('settingsChanged', changed));
  void revisionDownloads.removeLeftOvers();
  void repositoryPaths.removeLeftOvers();
  void removeLeftOverTempDirectories();
  registerApi(api, early);
  // `net` downloads only once Electron is ready.
  cmRuntime.start();
  followAppTheme(settings);
  handleQuitting(quitting);
  installDockMenu(windows);
  updates.checkPeriodically();
  registerAsLinkHandler();
  const openFirst = (): void => {
    openFirstWindow({ cm, windows, early, settings, commandLog, cmReady: () => cmRuntime.isReady() }, readAhead);
    links.windowsOpened();
  };
  void launched.then(openFirst, openFirst);
  // macOS keeps the app running with no window; clicking the Dock icon then opens the home screen.
  app.on('activate', () => windows.all().length === 0 && windows.open());
}

if (windowsStayInBackground(process.env, app.isPackaged)) {
  app.commandLine.appendSwitch(KEEP_COVERED_WINDOWS_DRAWING.switch, KEEP_COVERED_WINDOWS_DRAWING.value);
}

if (isTheRunningApp()) {
  appLog.write(startedText({ appVersion: app.getVersion(), platform: process.platform, osRelease: release(), arch: process.arch, electronVersion: process.versions.electron }));
  logAppHealth(app, appLog);
  followLaunch(cm);
  const launched = handleLaunchRequests(windows, (folder) => findWorkspaceRoot(cm, folder), cmRuntime);
  const links = receiveLinks(windows);
  // `cm` doesn't need Electron ready: the first screen's commands run while it gets there. Not while the app's own `cm`
  // still has to be set up: the window shows the setup first, and reads its screen once it's done.
  const namesAFolder = launchNamesAFolder();
  const cmReady = cmRuntime.isReady();
  const readAhead = cmReady ? readFirstScreenAhead({ cm, windows, early, settings }, namesAFolder) : null;
  launchTimeline.launched(launchKindOf({ cmReady, namesAFolder, readAhead }), readAhead?.failed === true);
  void app.whenReady().then(() => start(launched, readAhead, links));
} else {
  app.quit();
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  cm.dispose();
  revisionDownloads.dispose();
  repositoryPaths.dispose();
  lineMatcher.dispose();
});

launchTimeline.mark('mainModuleEvaluated');
