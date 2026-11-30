import { FileDiff as FileDiffInstance, Virtualizer } from '@pierre/diffs';
import { EditProvider, File, FileDiff, VirtualizerContext, WorkerPoolContext } from '@pierre/diffs/react';
import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useResolvedTheme } from '../../../app/settings/useResolvedTheme';
import { shownText } from '../../../lib/lineBreaks';
import { useExpandedDiffFocus } from '../../../components/useExpandedDiffFocus';
import { focusMain } from '../../../lib/mainFocus';
import { matchesShortcut } from '../../../lib/shortcuts';
import { hotkey } from '../../../lib/shortcutRegistry';
import { ActionContextMenu } from '../../../ui/menu/ActionContextMenu';
import { ChangeMap } from './ChangeMap';
import type { ChangeView } from './changeView';
import type { ComparisonMethod } from './comparisonMethod';
import { useDiffPreferences } from './diffPreferencesStore';
import type { EditorHandle } from './editorHandle';
import { attachesEditor, heldModifiedText, type HeldText } from './editorAttachment';
import { escapeWhileTyping } from './escapeWhileTyping';
import { useHighlightWorkers } from './highlightWorkers';
import { linesLayoutOf } from './keptPlace';
import { linesSelectable, shownSelection } from './lineLinkMode';
import { linkedLinesOf, selectedRangeOf } from './linkedLines';
import { scrollToLine } from './lineScroll';
import { scrollToAnnotationRow } from './annotationRowScroll';
import { LineBands } from './LineBands';
import { lineToReveal } from './lineToReveal';
import type { ChangedLine } from './changeBlocks';
import { LineMarkers } from './LineMarkers';
import { useDiffAnnotations } from './useDiffAnnotations';
import { useLineLinks } from './useLineLinks';
import { useLineTools } from './useLineTools';
import { useLineActionButton } from './LineActionButton';
import { releasingSelection } from './lineMenu';
import { useCodeMenu } from './useCodeMenu';
import { CodeFindBar } from './CodeFindBar';
import { findSeedOf } from './codeFind';
import { useCodeFind } from './useCodeFind';
import { useFoundLineMarks } from './useFoundLineMarks';
import { lineMenuOf, menuLinesOf, textDiffSides } from './codeTarget';
import type { LineDiff } from './lineDiff';
import { HIDE_NO_NEWLINE_CSS, showsNoNewlineMarker } from './noNewlineMarker';
import { PaneScrollbars } from './PaneScrollbars';
import { isTypingIn, modifiedTextPositionAt } from './pierreDom';
import { isReadyToEdit } from './pierreEditorReady';
import { installPierreLineComparison } from './pierreLineComparison';
import { pierreThemeName } from '../../../lib/codeTheme';
import { pierreDiffOptions, pierreFileOptions } from './pierreOptions';
import { installPierrePlainTextRender } from './pierrePlainTextRender';
import { installPierrePlainTextWordDiffs } from './pierrePlainTextWordDiffs';
import { installPierreSessionEndRefresh } from './pierreSessionEndRefresh';
import { caretLineCss, followsLayout, shownDiff, type DiffSides } from './shownDiff';
import { highlightedLanguage, syntaxHighlighting } from './syntaxHighlighting';
import { useBlockDiscard } from './useBlockDiscard';
import type { ChangeNavigation } from './useChangeNavigation';
import { useChangeMap } from './useChangeMap';
import { shownMapTicks } from './mapTicks';
import { useChangeView } from './useChangeView';
import { useKeptPlace } from './useKeptPlace';
import type { DiscardRequest } from './useLineDiscarding';
import { useMovedCode } from './useMovedCode';
import { usePierreEditor } from './usePierreEditor';
import { POINTER_FOCUS_ATTRIBUTE, usePointerFocusMark } from './usePointerFocusMark';
import { useShadowStyle } from './useShadowStyle';
import { useSyntaxHighlighter } from './useSyntaxHighlighter';
import { useWordMarksRefresh } from './useWordMarksRefresh';
import styles from './TextDiff.module.css';

const BOTH_SIDES: DiffSides = { original: true, modified: true };
const NO_CHANGES: ChangeNavigation['regions'] = [];

/** What the change map takes of the navigation through the diff's changes. */
export type ChangeSteps = Pick<ChangeNavigation, 'regions' | 'count'>;

// Typing re-diffs the text in Pierre: under the comparison method, like the diff it starts from.
installPierreLineComparison();
// A diff shown as plain text renders once, not again for every few rows scrolled into view.
installPierrePlainTextRender();
// A diff shown as plain text marks the words that changed, however long the file.
installPierrePlainTextWordDiffs();
// Leaving a diff typed into doesn't highlight it again on the way out.
installPierreSessionEndRefresh();

/**
 * The texts are the files' own, their lines broken by LF, CRLF or lone CRs. Pierre is given them as shown, lone CRs as
 * LFs (`shownText`), and the editor holds them so: what it reports goes back to the file's own line breaks upstream.
 */
interface TextDiffProps {
  original: string;
  /** The modified text the diff starts from; changing it replaces what the editor holds. */
  modified: string;
  /** The modified text as it is now, with unsaved edits. */
  current: string;
  /** The diff of `original` and `diffedText` under `comparisonMethod` (`lineDiff`): shown, and discarded from. */
  diff: LineDiff;
  /**
   * The modified text `diff` is of, what discards and a diff shown anew start from: `current`, or while a big text is
   * typed into, the text as it was when typing last paused (`diffsEveryKeystroke`).
   */
  diffedText: string;
  /** The modified side is typed into whole, without a diff: the diff has no lines to show. */
  wholeFile?: boolean;
  /** Used for the language of the syntax highlighting. */
  fileName: string;
  /** Which differences count; the text shown is always the original. */
  comparisonMethod: ComparisonMethod;
  /** Which sides are real versions: an added or private item shows alone, without an empty side next to it. */
  sides?: DiffSides;
  /** The modified side is typed into directly. */
  editable?: boolean;
  /** Receives the editor, to act on its text. */
  editorRef?: RefObject<EditorHandle | null>;
  /** Receives the modified side's text after every edit. */
  onEdit?: (text: string) => void;
  /** Offers to discard changes (whole or line by line); receives the modified text with them taken back. */
  onDiscard?: (request: DiscardRequest) => void;
  /** Undoes the last discard (⌘Z in the diff, outside the text). */
  onUndoDiscard?: () => void;
  /** Receives the diff's side of moving from change to change (`useChangeNavigation`). */
  changeViewRef?: RefObject<ChangeView | null>;
  /** The changes stepped through (`useChangeNavigation`), which the change map marks in the diff's scrollbar. */
  changes?: ChangeSteps;
  /** The diff scrolled. */
  onViewScroll?: () => void;
  /** A line is too long to draw unwrapped (`hasLineTooLongToDraw`): lines wrap whatever the preference. */
  wrapsLongLines?: boolean;
}

/**
 * Each side's code scrolls sideways, so Tab stops there to scroll it with the arrows: show where it stopped (after the
 * keyboard took it there, not a click). The caret's line keeps its diff color (the editor would tint it blue, like
 * picked lines): its number shows it. "No newline at end of file" reads as a note about the line above, not as one
 * more line of the file.
 */
const SHADOW_CSS = [
  '[data-no-newline] span { font-family: var(--font-ui); font-size: var(--text-xs); font-style: italic; }',
  `[data-code]:focus-visible:not([${POINTER_FOCUS_ATTRIBUTE}]) { outline: var(--focus-outline); outline-offset: -2px; }`,
  '[data-editor-active-line]:not([data-selected-line]) { --diffs-editor-active-line-source-mix: 100%; --mix-selection-light: 100%; --mix-selection-dark: 100%; }',
].join('\n');

/** Syntax-highlighted text diff, side by side or unified, optionally typed into on the modified side. */
export function TextDiff({ original, modified, current, diff, diffedText, wholeFile = false, fileName, comparisonMethod, sides = BOTH_SIDES, editable = false, editorRef, onEdit, onDiscard, onUndoDiscard, changeViewRef, changes, onViewScroll, wrapsLongLines = false }: TextDiffProps) {
  const theme = useResolvedTheme();
  const preferences = useDiffPreferences();
  const { layout } = preferences;
  const container = useRef<HTMLDivElement | null>(null);
  // Every diff (and the whole file) renders only the lines in view: files can be huge, and what's drawn again (a typing
  // pause's word marks, a line added, a theme switch) costs only those lines.
  const [virtualizer] = useState(() => new Virtualizer());
  const setContainer = useCallback(
    (element: HTMLDivElement | null) => {
      container.current = element;
      if (element) virtualizer.setup(element);
      else virtualizer.cleanUp();
    },
    [virtualizer],
  );
  const latest = useRef({ current: diffedText, diff });
  latest.current = { current: diffedText, diff };
  // Stable inputs: new objects would make Pierre load the files again. While the text is typed into, Pierre works out
  // the diff itself (with the same options, `pierreLineComparison`), so the text typed isn't among these memos' keys;
  // a diff shown anew (another comparison method, the whole file or its diff, the file changed on disk) starts from the
  // text as it is now (`latest`), unsaved edits included. Saving reads back what the editor holds: the diff shown
  // stays, and with it the editor's caret and undo (`heldModifiedText`).
  // A big diff renders only the lines in view; a read-only one shows as plain text at once and highlights in Pierre's
  // workers; past what's worth it, Pierre shows files with more lines than `tokenizeMaxLength` as plain text.
  const held = useRef<HeldText | undefined>(undefined);
  const shownFrom = heldModifiedText(held.current, modified);
  held.current = { modified, held: shownFrom, current };
  const highlighting = syntaxHighlighting(original, modified, editable);
  const lang = highlightedLanguage(highlighting, fileName);
  const newFile = useMemo(() => ({ name: fileName, lang, contents: shownText(latest.current.current) }), [fileName, lang, shownFrom, comparisonMethod, wholeFile]);
  const fileDiff = useMemo(
    () => ({ ...shownDiff(latest.current.diff.meta, sides, original, latest.current.current, editable), lang }),
    [fileName, lang, original, shownFrom, comparisonMethod, wholeFile, sides.original, sides.modified, editable],
  );
  // A diff highlighted in the workers gets the editor once it's highlighted in the editor's markup, or at once when
  // the user wants the caret in it before then (a click in the text, ⌘E).
  const [readyToEdit, setReadyToEdit] = useState<unknown>(null);
  const edit = attachesEditor({ editable, highlighting, readyFor: readyToEdit, shown: fileDiff });
  const attachNow = useCallback(() => setReadyToEdit(fileDiff), [fileDiff]);
  const { editor, fileDiff: shownFileDiff, createEditor, focusAt, typeWhileAttaching } = usePierreEditor(editorRef, container, { attached: edit, attach: attachNow });
  const shownRef = useRef(fileDiff);
  shownRef.current = fileDiff;
  // The diff Pierre rendered, to unfold the region holding a line before scrolling to it.
  const renderedDiff = useRef<FileDiffInstance<unknown, unknown> | null>(null);
  const revealAnnotated = useRef<() => void>(() => {});
  const onPostRender = useCallback((_element: unknown, instance: object) => {
    if (instance instanceof FileDiffInstance) renderedDiff.current = instance;
    revealAnnotated.current();
    if (isReadyToEdit(instance, shownRef.current)) setReadyToEdit((ready: unknown) => (ready === shownRef.current ? ready : shownRef.current));
  }, []);
  // Going to a line (a link's, Go to line's) shows it first: with unchanged lines collapsed, its region is folded away
  // and has no row to scroll to. Pierre's `revealLine` expands only that region, from its nearer end (`lineToReveal`).
  const revealFolded = (line: ChangedLine): void => {
    const newerLine = lineToReveal(latest.current.diff.meta.hunks, line.side, line.lineNumber);
    if (newerLine !== null) renderedDiff.current?.revealLine(newerLine);
  };
  const scrollToShownLine = (element: HTMLElement, line: ChangedLine): (() => void) => {
    revealFolded(line);
    return scrollToLine(element, line, virtualizer);
  };
  // A row a place adds under a line is gone to with its line, both shown whole (`scrollToAnnotationRow`).
  const scrollToShownRow = (element: HTMLElement, line: ChangedLine): (() => void) => {
    revealFolded(line);
    return scrollToAnnotationRow(element, line, virtualizer);
  };
  const parseDiffOptions = diff.options;
  // Pierre marks no words in the lines typed into, nor drops the original's old marks, until the file is saved.
  useWordMarksRefresh({ fileDiff: shownFileDiff, containerRef: container, current, shown: fileDiff });
  const canHighlight = useSyntaxHighlighter(pierreThemeName(theme), fileName);
  // What the place adds under the lines (a review's comments), each row's line unfolded once rendered.
  const { annotations, revealRows } = useDiffAnnotations({ containerRef: container, renderedDiff, hunks: diff.meta.hunks, shown: canHighlight, scrollTo: scrollToShownRow });
  revealAnnotated.current = revealRows;
  // A workspace file's diff picks lines of its own, to discard them; any other diff selects them for links.
  const lineLinks = useLineLinks({
    path: fileName,
    selectable: linesSelectable({ discards: Boolean(onDiscard), editable }),
    containerRef: container,
    shown: canHighlight,
    scrollTo: scrollToShownLine,
  });
  const findSeed = useMemo(() => findSeedOf(lineLinks.focusFind, lineLinks.focusLines), [lineLinks.focusFind, lineLinks.focusLines]);
  const layoutOverrides = { wrapsLongLines, focusLines: lineLinks.focusLines, wholeFile, followsLayout: followsLayout(sides, wholeFile) };
  const shownLayout = linesLayoutOf(preferences, layoutOverrides);
  const { collapseUnchanged, wrapLines } = shownLayout;
  // A workspace file's diff marks a link's lines as Pierre's selection until lines are picked to discard.
  const markedLines = useMemo(() => (lineLinks.focusLines ? selectedRangeOf(lineLinks.focusLines) : null), [lineLinks.focusLines]);
  const discard = useBlockDiscard({
    enabled: Boolean(onDiscard),
    diff: diff.meta,
    texts: { original, modified: diffedText },
    typed: current,
    comparisonMethod,
    layout,
    containerRef: container,
    onDiscard,
    onUndo: onUndoDiscard,
    markedLines,
  });
  // The lines selected offer a link to them (a chip by them) and their menu, where they are selected for links.
  const selectedForAction = useMemo(() => linkedLinesOf(lineLinks.range), [lineLinks.range]);
  const latestSelected = useRef(selectedForAction);
  latestSelected.current = selectedForAction;
  const placeAction = annotations?.lineAction;
  const select = lineLinks.select;
  const placeLineAction = useMemo(() => placeAction && releasingSelection(placeAction, () => latestSelected.current, () => select(null)), [placeAction, select]);
  const lineTools = useLineTools({
    containerRef: container,
    path: fileName,
    layout,
    range: lineLinks.range,
    selectable: lineLinks.selectedLines !== undefined,
    publishes: lineLinks.publishes,
    textOf: (side) => (side === 'old' ? original : diffedText),
    lineAction: placeLineAction,
  });
  // What the place does with a line (a review's comment on it), a button by the line under the pointer.
  const lineAction = useLineActionButton(placeLineAction, lineLinks.options, container, layout, selectedForAction);
  const codeSides = textDiffSides({ wholeFile, sides, editable, editorAttached: edit });
  // ⌘F and Find in the menu, on either side; ⌥⌘F (Ctrl+H) and Replace in the text typed into.
  const codeFind = useCodeFind({
    containerRef: container,
    textOf: (side) => (side === 'deletions' ? original : current),
    onlySide: codeSides.onlySide,
    typedInto: codeSides.typedInto,
    editor,
    scrollTo: scrollToShownLine,
  });
  // The line Find in files opened the file at: its matches marked, as the list marked them.
  useFoundLineMarks(container, findSeed, (side) => (side === 'deletions' ? original : current));
  // The code's right-click menu, the lines' entries in it where they're selected for links, and Go to line's key.
  const codeMenu = useCodeMenu({
    containerRef: container,
    scrollTo: scrollToShownLine,
    fileName,
    textOf: (side) => (side === 'deletions' ? original : current),
    sides: codeSides,
    editor,
    lines: menuLinesOf(lineLinks),
    lineMenu: lineMenuOf(lineTools.menu),
    findOn: codeFind.openFind,
  });
  const movedCode = useMovedCode({ diff: diff.meta, comparisonMethod, fileName, layout, containerRef: container, virtualizer, diffedText, typed: current });
  const tokenizeMaxLength = highlighting === 'off' ? 0 : undefined;
  const workers = useHighlightWorkers(highlighting === 'background');
  // An editable diff renders its tokens as the editor does (`useTokenTransformer`, which Pierre turns on once the editor
  // attaches) from the first render: otherwise the file is highlighted twice as it opens, before and after.
  const options = useMemo(
    () => ({
      ...pierreDiffOptions<string>({ theme, layout, collapseUnchanged, wrapLines }),
      parseDiffOptions,
      tokenizeMaxLength,
      useTokenTransformer: editable,
      onPostRender,
      ...lineLinks.options,
      ...lineAction.options,
      ...discard.options,
    }),
    [theme, layout, collapseUnchanged, wrapLines, parseDiffOptions, tokenizeMaxLength, editable, onPostRender, lineLinks.options, lineAction.options, discard.options],
  );
  const fileOptions = useMemo(() => ({ ...pierreFileOptions({ theme, wrapLines }), tokenizeMaxLength }), [theme, wrapLines, tokenizeMaxLength]);
  useShadowStyle(container, [SHADOW_CSS, showsNoNewlineMarker(original, diffedText) ? '' : HIDE_NO_NEWLINE_CSS, editable ? caretLineCss(shownText(diffedText)) : ''].join('\n'));
  const pointerFocus = usePointerFocusMark();
  // Switching how the lines are laid out keeps the line at the top where it was.
  useKeptPlace({ containerRef: container, virtualizer, shown: shownLayout, overrides: layoutOverrides });
  useChangeView({ changeViewRef, containerRef: container, virtualizer, editor, pickChange: discard.pickChange, opensOnLines: lineLinks.focusLines !== undefined || annotations?.opensAtRow === true });
  // Where the changes are, and the place's spots (a review's comments), marked in the diff's own scrollbar.
  const changeMap = useChangeMap({
    containerRef: container,
    virtualizer,
    regions: changes?.regions ?? NO_CHANGES,
    lineCounts: { deletions: diff.meta.deletionLines.length, additions: diff.meta.additionLines.length },
    bothSides: followsLayout(sides, wholeFile),
    ticks: shownMapTicks(annotations?.mapTicks, wholeFile),
    layoutKey: `${shownLayout.layout}:${collapseUnchanged}:${wrapLines}`,
  });
  const isTyping = (): boolean => isTypingIn(container.current);
  const expandedFocus = useExpandedDiffFocus();

  const onKeyDownCapture = (event: KeyboardEvent): void => {
    codeFind.onKeyDownCapture(event);
    if (event.isPropagationStopped()) return;
    const typesText = event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (typesText && typeWhileAttaching(event.key)) return event.preventDefault();
    if (!isTyping() || !matchesShortcut(event.nativeEvent, hotkey('leaveEditor'))) return;
    const action = escapeWhileTyping(editor.current?.getViewState().selections ?? [], discard.dropPickFirst(event));
    if (action === 'editor') return;
    event.preventDefault();
    event.stopPropagation();
    if (action === 'pick') return;
    editor.current?.blur();
    focusMain(document);
  };

  // Keys the editor took (⌘Enter for a blank line, ⌘D for the next match, ⌘Z) are its own: the app's shortcuts
  // (check in, diff the file) don't see them.
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented && isTyping()) return event.stopPropagation();
    codeMenu.onKeyDown(event);
    if (!event.defaultPrevented) discard.onKeyDown(event);
  };

  // Usually a few milliseconds, and only the first time a language shows up.
  if (!canHighlight) return <div className={styles.diff} />;

  return (
    <div className={styles.frame}>
      <ActionContextMenu entries={codeMenu.entries} onContextMenu={codeMenu.onContextMenu} onOpenChange={codeMenu.onOpenChange}>
        <div
          ref={setContainer}
          className={styles.diff}
          tabIndex={0}
          {...expandedFocus}
          role="region"
          aria-label={`Diff of ${fileName}`}
          data-change-map={changeMap ? '' : undefined}
          onKeyDownCapture={onKeyDownCapture}
          onKeyDown={onKeyDown}
          onPointerDown={discard.onPointerDown}
          onPointerDownCapture={(event) => {
            pointerFocus.onPointerDownCapture(event);
            codeFind.onPointerDownCapture(event);
            if (!editable || edit || wholeFile) return;
            const place = modifiedTextPositionAt(container.current, { x: event.clientX, y: event.clientY });
            if (place) focusAt(place);
          }}
          onPointerMove={discard.onPointerMove}
          onPointerLeave={discard.onPointerLeave}
          onScroll={onViewScroll}
          onFocus={pointerFocus.onFocus}
          onBlur={pointerFocus.onBlur}
        >
          {changeMap && <ChangeMap view={changeMap} count={changes?.count ?? 0} tickTip={annotations?.mapTickTip} containerRef={container} />}
          <EditProvider createEditor={createEditor}>
            {wholeFile ? (
              <VirtualizerContext.Provider value={virtualizer}>
                <File file={newFile} options={fileOptions} edit onEditChange={(event) => onEdit?.(event.file.contents)} disableWorkerPool style={{ minHeight: '100%' }} />
              </VirtualizerContext.Provider>
            ) : (
              <VirtualizerContext.Provider value={virtualizer}>
                <WorkerPoolContext.Provider value={workers}>
                  <FileDiff<string>
                    // Pierre computes the diff once per pair of files, whatever the options say later, and takes the
                    // workers and virtualizer when it's created; typing doesn't start it anew.
                    key={`${comparisonMethod}:${editable ? 'editable' : 'read-only'}:${highlighting}`}
                    fileDiff={fileDiff}
                    options={options}
                    selectedLines={shownSelection(discard.selectedLines, lineLinks.selectedLines)}
                    // A workspace file's diff discards from its gutter.
                    renderGutterUtility={discard.renderGutterUtility}
                    lineAnnotations={annotations?.rows}
                    renderAnnotation={annotations?.render}
                    edit={edit}
                    onEditChange={(event) => onEdit?.(event.editor.getText())}
                    onEditComplete={() => 'reject'}
                    disableWorkerPool={!workers}
                    style={{ minHeight: '100%' }}
                  />
                </WorkerPoolContext.Provider>
              </VirtualizerContext.Provider>
            )}
          </EditProvider>
          <PaneScrollbars containerRef={container} />
          {discard.overlay}
          {lineTools.chip}
          {annotations?.bands && annotations.bands.length > 0 && <LineBands containerRef={container} bands={annotations.bands} layout={layout} />}
          {annotations && annotations.markers.length > 0 && <LineMarkers containerRef={container} markers={annotations.markers} layout={layout} />}
          {movedCode}
          {lineAction.overlay}
        </div>
      </ActionContextMenu>
      {codeFind.bar && <CodeFindBar bar={codeFind.bar} />}
    </div>
  );
}
