import { GitGraph } from 'lucide-react';
import { useIssueReferences } from '../../components/issues/useIssueTrackers';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShowInFollowingWindow } from '../../app/pageWindow/useShowInFollowingWindow';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { detailsHidden, useDetailsPaneStore } from '../../components/detailsPaneStore';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { usePlaceRepositoryGuid } from '../../app/workspace/repositoryGuid';
import { usePlace, usePlaceRepository, useWorkspaceInfo } from '../../app/workspace/useWorkspace';
import { usePlaceUser } from '../../app/account/accounts';
import { ListWithDetails } from '../../components/ListWithDetails';
import { offersMerges } from '../../components/mergesOffered';
import { branchWorkedOn } from '../../components/workingObject';
import { EVERYONE, isEveryone, pickedNames } from '../../lib/peopleFilter';
import { pluralize } from '../../lib/text';
import { EmptyState } from '../../ui/EmptyState';
import { NoMatches } from '../../ui/NoMatches';
import { ViewHeader } from '../../ui/ViewHeader';
import { openReview } from '../codeReviews/codeReviewOperations';
import { useBranchReviews } from '../codeReviews/useBranchReviews';
import { useBranchesNearView } from './useBranchesNearView';
import { BRANCH_EXPLORER_DETAILS_KEY, setBranchPins, useAppliedExplorerRules, useAppliedUserColors, useBranchExplorerPreferences, useBranchPins, useGraphViewOptions } from './branchExplorerStore';
import { GraphCanvas, type GraphHighlights, type TimelineInputs } from './canvas/GraphCanvas';
import type { GraphCanvasHandle } from './canvas/graphCanvasHandle';
import type { GraphTarget } from './canvas/graphTargets';
import { followedPage } from './followedPage';
import { GraphDetails } from './details/GraphDetails';
import { followedObject } from './model/followedObject';
import { openSelection } from './graphActions';
import { handleGraphKey } from './graphKeyboard';
import { branchPositionsOf } from './branchPosition';
import { graphMenu } from './graphMenu';
import {
  leadOf,
  NOTHING_SELECTED,
  selectedOnGesture,
  selectionsLaidOut,
  selectionFor,
  selectionHighlights,
  selectionOfHit,
  severalSelected,
  type GraphSelection,
  type GraphSelections,
  type SelectGesture,
} from './graphSelection';
import { GraphFilterBar } from './GraphFilterBar';
import { openBranchExplorerOptionsDialog } from './BranchExplorerOptionsDialog';
import { GraphNavControls } from './GraphNavControls';
import { GraphSearch } from './GraphSearch';
import { GraphSkeleton } from './GraphSkeleton';
import type { GraphFocus } from './model/filterGraph';
import { rememberedPerHistory } from './model/rememberedPerHistory';
import { NO_RULE_COLORS, ruleColors as ruleColorsOf } from './model/ruleColors';
import { changesetUserHues, historyAuthors, withUserColors } from './model/userColors';
import { describeSelection } from './model/describeSelection';
import { homeTarget } from './model/homeTarget';
import { pendingBranchOf } from './model/pendingChangeset';
import { searchHighlight, type SearchHit } from './model/searchGraph';
import { useBranchExplorerCommands } from './useBranchExplorerCommands';
import { useBranchExplorerData } from './useBranchExplorerData';
import { useCreatedBranchReveal } from './useCreatedBranchReveal';
import { useGraphLayout } from './useGraphLayout';
import { useFirstHitArrival } from './useFirstHitArrival';
import { useGraphSearch } from './useGraphSearch';
import { useOpeningView } from './useOpeningView';
import { usePendingChangeset } from './usePendingChangeset';
import { useRevealRequest } from './useRevealRequest';
import { useRuleMatches } from './useRuleMatches';
import { shareOwners } from './timeline/shareOwners';
import { TimelineToggleButton } from './timeline/TimelineToggleButton';
import { useTimelineSlideIn } from './timeline/useTimelineSlideIn';
import styles from './BranchExplorerView.module.css';


export function BranchExplorerView() {
  const place = usePlace();
  const { data: workspace } = useWorkspaceInfo();
  const placeRepository = usePlaceRepository();
  const issues = useIssueReferences();
  // What the Branch Explorer keeps per repository is read and written by its GUID only once it's known.
  const repositoryGuid = usePlaceRepositoryGuid();
  const { data, isPending, isFetching, isPlaceholderData, error } = useBranchExplorerData();
  const preferences = useBranchExplorerPreferences();
  const { hideMergedBranches, onlyRelatedToCurrent, visibleBranches, people, showTimeline } = preferences;
  const viewOptions = useGraphViewOptions();
  const rules = useAppliedExplorerRules(repositoryGuid);
  const userColors = useAppliedUserColors(repositoryGuid);
  const pins = useBranchPins(repositoryGuid);
  const positions = branchPositionsOf(repositoryGuid, pins, setBranchPins);
  const ruleMatches = useRuleMatches(rules);
  const detailsOpen = useDetailsPaneStore((state) => !detailsHidden(state, BRANCH_EXPLORER_DETAILS_KEY));

  const me = usePlaceUser();
  const highlightedAuthors = useMemo(() => pickedNames(people, me), [people, me]);
  const canvasRef = useRef<GraphCanvasHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [selections, setSelectionsState] = useState<GraphSelections>(NOTHING_SELECTED);
  // A right-click selects, then asks for the menu in the same event: the menu reads the selection before React renders.
  const selectionsRef = useRef<GraphSelections>(NOTHING_SELECTED);
  const setSelections = useCallback((next: GraphSelections) => {
    selectionsRef.current = next;
    setSelectionsState(next);
  }, []);
  /** The keyboard, the details, the following window and going to an object work on one: the last one picked. */
  const selection = leadOf(selections);
  const setSelection = useCallback((next: GraphSelection | null) => setSelections(next ? [next] : NOTHING_SELECTED), [setSelections]);
  const [focus, setFocus] = useState<GraphFocus | null>(null);
  /** How far the last focus reached; the next one starts there. */
  const [focusHops, setFocusHops] = useState(1);
  const search = useGraphSearch();
  /** Changesets the user expanded out of "+N" nodes. */
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());

  const repository = placeRepository ?? '';
  const currentBranch = branchWorkedOn(workspace?.selector) ?? null;
  const homeChangeset = workspace?.loadedChangeset ?? null;
  // On a label or a changeset, the workspace's changes go on the loaded changeset's branch.
  const pendingBranch = useMemo(() => pendingBranchOf(currentBranch, homeChangeset, data?.changesets), [currentBranch, homeChangeset, data]);
  const { pending, count: pendingChangeCount } = usePendingChangeset(homeChangeset, pendingBranch);

  const { filtered, fullLayout, layout, searchHits } = useGraphLayout({
    data,
    focus,
    currentBranch,
    homeChangeset,
    pending,
    expanded,
    search: search.shown,
    selectedChangeset: selection?.kind === 'changeset' ? selection.id : null,
    rules,
    matches: ruleMatches,
    pins,
  });
  useEffect(() => {
    if (!layout) return;
    const laidOut = selectionsLaidOut(selectionsRef.current, layout);
    if (laidOut !== selectionsRef.current) setSelections(laidOut);
  }, [layout, setSelections]);

  const formatColors = useMemo(
    () => (data ? rememberedPerHistory(data, 'ruleColors', [rules, ruleMatches, currentBranch], () => ruleColorsOf(data, rules, ruleMatches, currentBranch)) : NO_RULE_COLORS),
    [data, rules, ruleMatches, currentBranch],
  );
  // A format rule's color wins over the color given to the changeset's author (`withUserColors`).
  const ruleColors = useMemo(
    () => (data ? withUserColors(formatColors, rememberedPerHistory(data, 'userHues', [userColors], () => changesetUserHues(data, userColors))) : formatColors),
    [data, formatColors, userColors],
  );
  const authors = useMemo(() => (data ? rememberedPerHistory(data, 'authors', [], () => historyAuthors(data)) : []), [data]);
  const branchNames = useMemo(() => (data ? rememberedPerHistory(data, 'branchNames', [], () => data.branches.map((branch) => branch.name).sort()) : []), [data]);
  // Only the branches whose headers are in view or near it, as the canvas reports them, read in blocks.
  const [branchesNear, reportBranchesNear] = useBranchesNearView();
  const reviews = useBranchReviews(branchesNear);
  // What the hits light up, found once per search: selecting and stepping through the hits only moves `active`.
  const searchLit = useMemo(
    () => (search.shown.trim() && fullLayout ? searchHighlight(fullLayout, searchHits, null) : null),
    [search.shown, fullLayout, searchHits],
  );
  const activeHit = searchHits[search.activeHitIndex] ?? null;
  const highlights = useMemo<GraphHighlights>(
    () => ({
      ...selectionHighlights(selections),
      homeChangeset,
      pendingChangeCount,
      currentBranch,
      highlightedAuthors,
      search: searchLit && { ...searchLit, active: activeHit },
      searchQuery: search.shown.trim(),
      options: viewOptions,
      reviews,
    }),
    [selections, homeChangeset, pendingChangeCount, currentBranch, highlightedAuthors, search.shown, searchLit, activeHit, viewOptions, reviews],
  );
  const timelineShare = useMemo(() => shareOwners(people, me), [people, me]);
  const { slideIn: timelineSlidesIn, slidIn: timelineSlidIn } = useTimelineSlideIn(showTimeline);
  const timeline = useMemo<TimelineInputs | null>(
    () =>
      showTimeline
        ? { owners: timelineShare.owners, shareWord: timelineShare.word, searchHits: search.shown.trim() ? searchHits : [], slideIn: timelineSlidesIn, onSlidIn: timelineSlidIn }
        : null,
    [showTimeline, timelineShare, search.shown, searchHits, timelineSlidesIn, timelineSlidIn],
  );
  useShowInFollowingWindow(followedPage(layout ? followedObject(layout, selection, repository) : null));

  const goToChangeset = useCallback((id: number) => {
    setSelection({ kind: 'changeset', id });
    canvasRef.current?.revealChangeset(id);
  }, []);

  const focusOn = (branch: string, hops: number): void => {
    setFocus({ branch, hops });
    setFocusHops(hops);
  };

  const clearFilters = (): void => {
    setFocus(null);
    preferences.set({ onlyRelatedToCurrent: false, hideMergedBranches: false, visibleBranches: null, people: EVERYONE });
  };

  const home = useMemo(() => layout && homeTarget(layout, homeChangeset, pendingBranch), [layout, homeChangeset, pendingBranch]);
  const goHome = useCallback(() => {
    // The workspace isn't in the graph (older than the dates shown, on a branch filtered out): the newest history.
    if (!home) return canvasRef.current?.showNewest();
    setSelection(home);
    canvasRef.current?.centerOn(home);
  }, [home]);

  const fit = useCallback(() => canvasRef.current?.fit(), []);
  const zoomBy = useCallback((factor: number) => canvasRef.current?.zoomBy(factor), []);
  useOpeningView(layout, home, canvasRef);
  const find = useCallback(() => {
    searchRef.current?.focus();
    searchRef.current?.select();
  }, []);
  useBranchExplorerCommands({ goHome, fit, find });

  const frameBranch = (name: string): void => {
    setSelection({ kind: 'branch', name });
    canvasRef.current?.frameBranch(name);
  };
  useRevealRequest({
    layout,
    settled: !isFetching && !isPlaceholderData,
    filtersActive: focus !== null || onlyRelatedToCurrent || hideMergedBranches || visibleBranches !== null || !isEveryone(people),
    clearFilters,
    reveal: (hit) => {
      const selection = selectionOfHit(hit);
      if (selection.kind === 'branch') return frameBranch(selection.name);
      setSelection(selection);
      if (selection.kind === 'changeset') canvasRef.current?.frameChangeset(selection.id);
    },
  });
  const revealCreatedBranch = useCreatedBranchReveal(layout, frameBranch);

  const goToHit = (hit: SearchHit): void => {
    const selection = selectionOfHit(hit);
    setSelection(selection);
    if (selection.kind === 'branch') canvasRef.current?.revealBranch(selection.name);
    else if (selection.kind === 'changeset') canvasRef.current?.revealChangeset(selection.id);
  };

  const stepSearch = (direction: 1 | -1): void => {
    const hit = search.step(direction, fullLayout, searchHits);
    if (hit) goToHit(hit);
  };
  useFirstHitArrival(search, fullLayout, searchHits, goToHit);

  const menuFor = (target: GraphTarget | null) =>
    graphMenu(target, {
      place,
      workspaceKind: workspace?.kind,
      layout: layout!,
      currentBranch: currentBranch ?? undefined,
      loadedChangeset: workspace?.loadedChangeset,
      repository: placeRepository,
      goToChangeset,
      showRelatedTo: (name) => focusOn(name, focusHops),
      revealCreatedBranch,
      selections: selectionsRef.current,
      positions,
      issues,
    });

  const select = (target: GraphTarget | null, gesture: SelectGesture): void => {
    if (target?.kind === 'codeReview') openReview(target.review);
    else if (target?.kind === 'collapsed') setExpanded((current) => new Set([...current, ...target.node.collapsed!.map((changeset) => changeset.id)]));
    else setSelections(selectedOnGesture(selectionsRef.current, target, gesture));
  };

  const activate = (target: GraphTarget): void => {
    if (layout) openSelection(layout, selectionFor(target), repository);
  };

  const onKeyDown = (event: React.KeyboardEvent): void =>
    handleGraphKey(event, {
      layout,
      selection,
      selections: selectionsRef.current,
      select: setSelection,
      homeChangeset,
      repository,
      mergesOffered: offersMerges({ place, workspaceKind: workspace?.kind }),
      canvas: canvasRef,
      goHome,
      find,
      fit,
      zoomBy,
      toggleDetails: () => useDetailsPaneStore.getState().toggleHidden(BRANCH_EXPLORER_DETAILS_KEY),
      exitFocus: () => setFocus(null),
      positions,
    });

  const header = (
    <ViewHeader
      title="Branch Explorer"
      detailsToggle={<DetailsToggleButton detailsKey={BRANCH_EXPLORER_DETAILS_KEY} />}
      subtitle={layout && filtered && `${pluralize(filtered.changesets.length, 'changeset')} · ${pluralize(layout.lanes.length, 'branch', 'branches')}`}
      actions={
        <>
          <GraphSearch
            search={search.text}
            onSearchChange={search.change}
            position={search.text.trim() ? { current: search.activeHitIndex + 1, total: searchHits.length } : null}
            onStep={stepSearch}
            inputRef={searchRef}
            onLeave={() => canvasRef.current?.focus()}
          />
          <ViewRefreshButton fetching={isFetching} />
          <TimelineToggleButton />
        </>
      }
    >
      <GraphFilterBar
        branches={branchNames}
        authors={authors}
        onZoom={zoomBy}
        onFit={fit}
        onGoHome={goHome}
        focus={focus}
        onFocusHopsChange={(hops) => focus && focusOn(focus.branch, hops)}
        onExitFocus={() => setFocus(null)}
      />
    </ViewHeader>
  );

  // The graph's pane and the details' in place while the history is read; nothing is selected yet, so the details are blank.
  if (isPending) {
    return (
      <>
        {header}
        <div className={styles.body}>
          <ListWithDetails detailsKey={BRANCH_EXPLORER_DETAILS_KEY} list={<GraphSkeleton timeline={showTimeline} />} details={null} />
        </div>
      </>
    );
  }
  if (error) return <>{header}<EmptyState title="Couldn't load the history" description={error.message} /></>;
  // Nothing to draw keeps the two panes too: the filters' notice where the graph goes, the empty range beside it.
  if (layout && layout.columnCount === 0 && data && data.changesets.length > 0) {
    return (
      <>
        {header}
        <div className={styles.body}>
          <ListWithDetails
            detailsKey={BRANCH_EXPLORER_DETAILS_KEY}
            list={<NoMatches icon={<GitGraph size={22} />} noun="branches" hint="Check some branches in the Branches filter, or show every branch again." onClear={clearFilters} />}
            details={null}
          />
        </div>
      </>
    );
  }
  if (!layout || layout.columnCount === 0) {
    const emptyRange = <EmptyState icon={<GitGraph size={22} />} title="No history in this range" description="Choose a longer date range to see more changesets." />;
    return (
      <>
        {header}
        <div className={styles.body}>
          <ListWithDetails
            detailsKey={BRANCH_EXPLORER_DETAILS_KEY}
            // With the details closed, the graph's pane says it.
            list={detailsOpen ? <div className={styles.emptyGraph} /> : emptyRange}
            details={emptyRange}
          />
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <div className={styles.body} onKeyDown={onKeyDown}>
        <div className="visually-hidden" aria-live="polite" aria-atomic="true">
          {severalSelected(selections)?.summary ?? describeSelection(layout, selection, homeChangeset)}
        </div>
        <ListWithDetails
          detailsKey={BRANCH_EXPLORER_DETAILS_KEY}
          list={
            <GraphCanvas
              ref={canvasRef}
              layout={layout}
              highlights={highlights}
              onBranchesNearView={reportBranchesNear}
              ruleColors={ruleColors}
              onSelect={select}
              onActivate={activate}
              contextMenu={menuFor}
              timeline={timeline}
            >
              <GraphNavControls onGoHome={goHome} onFit={fit} onZoom={zoomBy} onOpenOptions={openBranchExplorerOptionsDialog} />
            </GraphCanvas>
          }
          details={
            <GraphDetails
              selection={selection}
              several={severalSelected(selections)}
              layout={layout}
              pendingChangeCount={pendingChangeCount}
              menuFor={menuFor}
              goToChangeset={goToChangeset}
              selectBranch={(name) => setSelection({ kind: 'branch', name })}
            />
          }
        />
      </div>
    </>
  );
}
