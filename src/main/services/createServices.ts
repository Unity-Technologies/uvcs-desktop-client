import type { UvcsApi } from '@shared/api';
import { workspacePlace } from '@shared/domain/place';
import type { KeptAsideFile } from '@shared/domain/switchWithChanges';
import { ProfileList } from '../cm/ProfileList';
import { homedir } from 'node:os';
import { app, nativeImage } from 'electron';
import { sendEvent, sendEventToCaller } from '../ipc/sendEvent';
import { allBundleIds } from '../system/apps/appIdentities';
import { diskFileSystem } from '../system/apps/appFileSystem';
import { AppIcons } from '../system/apps/AppIcons';
import { ExternalAppsCatalog } from '../system/apps/ExternalAppsCatalog';
import { InstalledAppsCache } from '../system/apps/installedApps';
import { launchApp } from '../system/apps/launchApp';
import { readInstalledApps } from '../system/apps/readInstalledApps';
import { LeftChangesFinder } from '../workspace/leftChanges';
import { SwitchShelveRecords } from '../workspace/switchShelveRecords';
import { createAccountsService } from './accountsService';
import { createAnnotateService } from './annotateService';
import { createAppsService } from './appsService';
import { createAttributesService } from './attributesService';
import { createBranchExplorerService } from './branchExplorerService';
import { createBranchesService } from './branchesService';
import { createChangesetsService } from './changesetsService';
import { createCodeReviewsService } from './codeReviewsService';
import { createReviewCommentsService } from './reviewCommentsService';
import { createContentService } from './contentService';
import { createDeletedItemsService } from './deletedItemsService';
import { createDiffService } from './diffService';
import { createExplorerService } from './explorerService';
import { createDownloadsService } from './downloadsService';
import { createFindInFilesService } from './findInFilesService';
import { createHistoryService } from './historyService';
import { createIssueTrackersService } from './issueTrackersService';
import { createLabelsService } from './labelsService';
import { createLeftChangesService } from './leftChangesService';
import { createLocksService } from './locksService';
import { createMergeService } from './mergeService';
import { createMergeToolsService } from './mergeToolsService';
import { createPendingChangesService } from './pendingChangesService';
import { createPermissionsService } from './permissionsService';
import { createRepositoriesService } from './repositoriesService';
import { createReviewService } from './reviewService';
import { createSettingsService } from './settingsService';
import { createShelvesService } from './shelvesService';
import { createSyncService } from './syncService';
import { createSystemService } from './systemService';
import { createCmRuntimeService } from './cmRuntimeService';
import { createToolsService } from './toolsService';
import { createUnityAssetsService } from './unityAssetsService';
import { createUpdatesService } from './updatesService';
import { createWindowsService } from './windowsService';
import { createWorkspacesService } from './workspacesService';
import { createXlinksService } from './xlinksService';
import type { AppsContext, BranchNamesContext, ProfilesContext, ServiceContext, SwitchContext } from './ServiceContext';

export function createServices(context: ServiceContext): UvcsApi {
  const switchShelves = new SwitchShelveRecords(context.settings);
  const tellKeptAside = (workspacePath: string, files: KeptAsideFile[]) => sendEventToCaller('filesKeptAside', { workspacePath, files });
  const knownBranchName = (workspacePath: string, branchId: number) => context.branchNames.knownName(workspacePlace(workspacePath), branchId);
  const switching: SwitchContext = { switchShelves, leftChanges: new LeftChangesFinder(context.cm, switchShelves, context.headers, tellKeptAside, knownBranchName) };
  const naming: BranchNamesContext = { branchNames: context.branchNames };
  const apps = appsContext(context);
  const profiles: ProfilesContext = { profiles: new ProfileList(context.cm) };

  return {
    accounts: createAccountsService(context, profiles),
    annotate: createAnnotateService(context),
    apps: createAppsService(apps),
    attributes: createAttributesService(context),
    branchExplorer: createBranchExplorerService(context, naming),
    branches: createBranchesService(context, naming),
    changesets: createChangesetsService(context),
    codeReviews: createCodeReviewsService(context, naming),
    reviewComments: createReviewCommentsService(context, naming),
    content: createContentService(context),
    deletedItems: createDeletedItemsService(context),
    diff: createDiffService(context),
    downloads: createDownloadsService(context),
    explorer: createExplorerService(context),
    findInFiles: createFindInFilesService(context),
    history: createHistoryService(context, apps),
    issueTrackers: createIssueTrackersService(context),
    labels: createLabelsService(context),
    leftChanges: createLeftChangesService(context, switching),
    locks: createLocksService(context),
    merge: createMergeService(context, switching),
    mergeTools: createMergeToolsService(context, apps),
    pendingChanges: createPendingChangesService(context, switching),
    permissions: createPermissionsService(context),
    repositories: createRepositoriesService(context, profiles),
    review: createReviewService(context),
    settings: createSettingsService(context),
    shelves: createShelvesService(context, switching),
    sync: createSyncService(context),
    system: createSystemService(context, profiles),
    cmRuntime: createCmRuntimeService(context),
    tools: createToolsService(context, launchApp),
    unityAssets: createUnityAssetsService({ watchers: context.watchers, trees: context.repositoryTrees, downloads: context.revisionDownloads, windowDownloads: context.windowDownloads }),
    updates: createUpdatesService(context),
    windows: createWindowsService(context),
    workspaces: createWorkspacesService(context, switching, (workspacePath) => sendEvent('workspaceKindChanged', { workspacePath })),
    xlinks: createXlinksService(context, switching),
  };
}

function appsContext({ cm, settings }: ServiceContext): AppsContext {
  const installedApps = new InstalledAppsCache(() => readInstalledApps(process.platform, process.env, homedir(), allBundleIds()));
  const where = () => ({ platform: process.platform, env: process.env, home: homedir(), cmPath: cm.executable });
  return { installedApps, apps: new ExternalAppsCatalog({ installedApps, settings, where, fs: diskFileSystem, launch: launchApp }), icons: new AppIcons(process.platform, { thumbnail: readThumbnail, fileIcon: readFileIcon }) };
}

/** Drawn at 14-18 px; twice that for high-density screens. */
const ICON_SIZE = { width: 36, height: 36 };

async function readThumbnail(path: string): Promise<string | undefined> {
  const image = await nativeImage.createThumbnailFromPath(path, ICON_SIZE);
  return image.isEmpty() ? undefined : image.toDataURL();
}

/** Windows' 'large' file icon is 48 px: its 'normal' 32 px one, drawn at `ICON_SIZE`, looks soft at 200% scaling. */
async function readFileIcon(path: string): Promise<string | undefined> {
  const image = await app.getFileIcon(path, { size: 'large' });
  return image.isEmpty() ? undefined : image.toDataURL();
}
