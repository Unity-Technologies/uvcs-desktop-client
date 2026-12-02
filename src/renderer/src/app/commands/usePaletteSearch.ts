import { useMemo } from 'react';
import { useIssueReferences } from '../../components/issues/useIssueTrackers';
import { placeId, type Place } from '@shared/domain/place';
import { changesByPath } from '@shared/domain/pendingChanges';
import { useServerAccount } from '../account/accounts';
import { serverOfPlace } from '../workspace/placeOrigin';
import { peopleSeenIn } from '../../components/people/usePeopleSeen';
import { branchWorkedOn } from '../../components/workingObject';
import { isCheckinCandidate } from '../../features/pendingChanges/changeCategories';
// The palette lists changes as the flat list does.
import { sortChanges } from '../../features/pendingChanges/changeOrder';
import { createFuzzyIndex } from '../../lib/fuzzyIndex';
import { createWordFilterIndex } from '../../lib/wordFilterIndex';
import type { ResultContext } from './objectResults';
import { paletteBranches, paletteGroups, reviewNumberToLookUp } from './paletteGroups';
import { palettePeople } from './personResults';
import { indexPeople } from '../../lib/peopleIndex';
import { isSearching, type PaletteScope } from './paletteScope';
import type { SearchGroup } from './searchResults';
import { NOWHERE, usePaletteLists } from './usePaletteLists';
import { useChangesetSearch, usePaletteServerSearch, useRefreshWhenMissing } from './usePaletteServerSearch';

export interface PaletteSearch {
  groups: SearchGroup[];
  /** Some list or server search is still running; more results may come. */
  isLoading: boolean;
}

/**
 * Searches the workspace files and the repository objects (branches, labels, changesets, shelves, code reviews)
 * for the command palette, in two layers (the palette ranks the groups against each other, see `rankGroups`):
 * - cached lists, fetched once and refreshed in the background, answer every keystroke instantly and fuzzily; a
 *   branch or label is found by the words of its description too, as its own view's filter finds it;
 * - once typing pauses, `cm find ... like` asks the server for what the cache may miss (objects created since, or
 *   beyond the cached limits). Changeset comments take seconds to search on big repositories, so only on demand.
 * Without a search it lists what is at hand: the pending changes, the current, recent and newest branches, the
 * latest changesets and shelves. People (`@`) are the owners of those lists and those the views showed, no query of
 * their own. Sections outside `scope` are left out.
 */
export function usePaletteSearch(shown: Place | null, query: string, scope: PaletteScope): PaletteSearch {
  const enabled = shown !== null;
  const place = shown ?? NOWHERE;
  const term = query.trim();
  const { files, pendingChanges, workspace, recentBranchGuids: recentBranches, branches, hiddenBranches, labels, changesets, shelves, codeReviews } =
    usePaletteLists(shown);
  const server = usePaletteServerSearch(shown, term, scope, codeReviews.data);
  const { term: serverTerm, branches: foundBranches, labels: foundLabels, shelves: foundShelves, codeReviews: foundCodeReviews, reviewNumbered } = server;
  const { term: changesetSearchTerm, found: foundChangesets, start: setChangesetSearchTerm } = useChangesetSearch(shown);

  // Branches and labels are cached in full, so a server match missing from them means they are out of date.
  useRefreshWhenMissing(foundBranches.data, branches.data, place, 'branches');
  useRefreshWhenMissing(foundLabels.data, labels.data, place, 'labels');

  const fileIndex = useMemo(() => createFuzzyIndex(files.data?.map((entry) => entry.path) ?? []), [files.data]);
  // The hidden branches join once read; until then the visible ones answer.
  const everyBranch = useMemo(() => branches.data && paletteBranches(branches.data, hiddenBranches.data ?? []), [branches.data, hiddenBranches.data]);
  const branchIndex = useMemo(() => createFuzzyIndex(everyBranch?.map((branch) => branch.name) ?? []), [everyBranch]);
  const labelIndex = useMemo(() => createFuzzyIndex(labels.data?.map((label) => label.name) ?? []), [labels.data]);
  const branchWords = useMemo(() => createWordFilterIndex(everyBranch?.map((branch) => [branch.name, branch.comment]) ?? []), [everyBranch]);
  const labelWords = useMemo(() => createWordFilterIndex(labels.data?.map((label) => [label.name, label.comment]) ?? []), [labels.data]);
  const asksForPeople = scope === 'people';
  // Only people need who the user is. The palette opens on the home screen too, with no place: it comes from the
  // palette's own place, not the window's.
  const me = useServerAccount(enabled && asksForPeople ? serverOfPlace(place, workspace.data) : undefined)?.user;
  // Indexed only once asked for: one walk of every list's owners.
  const people = useMemo(() => {
    if (!enabled || !asksForPeople) return undefined;
    const owners = [everyBranch, labels.data, changesets.data, shelves.data, codeReviews.data].flatMap((list) => (list ?? []).map((row) => row.owner));
    return indexPeople(palettePeople(owners, peopleSeenIn(placeId(place)), me));
  }, [enabled, asksForPeople, everyBranch, labels.data, changesets.data, shelves.data, codeReviews.data, place, me]);
  const changes = useMemo(() => sortChanges((pendingChanges.data?.changes ?? []).filter(isCheckinCandidate)), [pendingChanges.data]);

  const serverWaits = (search: { isFetching: boolean }): boolean => server.searches && (serverTerm !== term || search.isFetching);
  // A number typed waits for its review's lookup through the pause too, as the searches do.
  const looksUpReview = enabled && reviewNumberToLookUp(term, scope, codeReviews.data) !== undefined && (serverTerm !== term || reviewNumbered.isFetching);
  const isLoading =
    enabled &&
    isSearching(
      [
        { section: 'files', waiting: files.isPending },
        { section: 'branches', waiting: branches.isPending || hiddenBranches.isPending || serverWaits(foundBranches) },
        { section: 'labels', waiting: labels.isPending || serverWaits(foundLabels) },
        { section: 'changesets', waiting: changesets.isPending },
        { section: 'shelves', waiting: shelves.isPending || serverWaits(foundShelves) },
        { section: 'codeReviews', waiting: codeReviews.isPending || serverWaits(foundCodeReviews) || looksUpReview },
        { section: 'people', waiting: branches.isPending || labels.isPending || changesets.isPending || shelves.isPending || codeReviews.isPending },
      ],
      scope,
    );

  const issues = useIssueReferences();
  const groups = useMemo(() => {
    if (!enabled) return [];
    const changeByPath = changesByPath(changes);
    const context: ResultContext = {
      place,
      workspaceKind: workspace.data?.kind,
      term,
      currentBranch: branchWorkedOn(workspace.data?.selector),
      me,
      loadedChangeset: workspace.data?.loadedChangeset,
      workspaceOn: workspace.data?.selector,
      changelists: pendingChanges.data?.changelists ?? [],
      changeAt: (changePath) => changeByPath.get(changePath),
      issues,
    };
    return paletteGroups({
      scope,
      context,
      lists: {
        files: files.data && { items: files.data, index: fileIndex },
        changes,
        branches: everyBranch && { items: everyBranch, index: branchIndex, words: branchWords },
        labels: labels.data && { items: labels.data, index: labelIndex, words: labelWords },
        changesets: changesets.data,
        shelves: shelves.data,
        codeReviews: codeReviews.data,
        recentBranchGuids: recentBranches,
        people,
      },
      server: {
        term: serverTerm,
        branches: foundBranches.data,
        labels: foundLabels.data,
        shelves: foundShelves.data,
        codeReviews: foundCodeReviews.data,
        reviewNumbered: reviewNumbered.data,
      },
      changesetSearch: {
        term: changesetSearchTerm,
        found: foundChangesets.data,
        isFetching: foundChangesets.isFetching,
        error: foundChangesets.error,
        start: setChangesetSearchTerm,
      },
    });
  }, [
    enabled,
    place,
    term,
    scope,
    serverTerm,
    workspace.data,
    me,
    issues,
    people,
    recentBranches,
    pendingChanges.data,
    changes,
    fileIndex,
    files.data,
    branchIndex,
    branchWords,
    everyBranch,
    labelIndex,
    labelWords,
    labels.data,
    changesets.data,
    shelves.data,
    codeReviews.data,
    foundBranches.data,
    foundLabels.data,
    foundShelves.data,
    foundCodeReviews.data,
    reviewNumbered.data,
    changesetSearchTerm,
    foundChangesets.data,
    foundChangesets.isFetching,
    foundChangesets.error,
  ]);

  return { groups, isLoading };
}
