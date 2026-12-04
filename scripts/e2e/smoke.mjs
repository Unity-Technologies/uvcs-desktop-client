// `npm run e2e`: a light pass over the built app (run `npm run build` first), against the fake `cm` and a workspace
// in a temp folder (scripts/e2e/README.md). Opens the workspace, visits every view and every kind of page (`PAGES`: a
// merge with conflicts, a history, the repository at a changeset...), a diff in a new window, a model diff, a branch's
// permissions, the command palette, a link pasted in it and Settings, switches the theme; fails on any renderer
// error, any `cm` command the fake doesn't know, a view that doesn't show, a step that sends the same server command
// twice, or content cut off where nothing scrolls. It asserts only that things appear, never pixels or copy. Screenshots go to
// <tmp>/uvcs-e2e-shots/<checkout>-<hash>, or `UVCS_E2E_SHOTS`/<checkout>-<hash>.
// A step earns its place only for what unit tests can't reach (scripts/e2e/README.md "What belongs here").
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { commandsByStep, duplicateReport, needsServer, readableCommandLine, readCommandLog } from '../build/duplicateServerCommands.mts';
import { findClippedFocusRings } from './clippedFocusRings.mjs';
import { cutOffArguments, findCutOffContent } from './cutOffContent.mjs';
import { fakeCmExecutable } from './fakeCm/executable.mjs';
import { createWorkspace, WATCHED_FOLDER } from './workspaceFixture.mjs';

/** The sidebar's views by their accessible names, in its order (`VIEWS` in viewRegistry.ts): a new view is one line. */
const VIEWS = ['Changes', 'Incoming', 'Files', 'Branch Explorer', 'Changesets', 'Branches', 'Labels', 'Shelves', 'Attributes', 'Merge requests', 'Locks', 'Sync'];
/**
 * Every kind of page (`Page` in pages.ts), each opened by a step that waits for it (`pageShown`): a new kind is one
 * line here and a step, or `smokeOpensEveryPage.test.ts` fails.
 */
const PAGES = ['history', 'diff', 'merge', 'codeReview', 'browseRepository'];
/** Those a repository explored without a workspace shows (`showsView`): its Files are a branch's latest tree. */
const REPOSITORY_VIEWS = VIEWS.filter((view) => !['Changes', 'Incoming', 'Sync'].includes(view));
/**
 * Server commands still sent twice within a step on main (`duplicateReport`), each allowed in its step only, until the
 * change named removes it: `{ step: 'Open workspace', command: 'status --header', why: '#349: what removes it' }`.
 * One that no longer happens only warns, so those changes can merge in any order; then its line goes. None today.
 */
const KNOWN_DUPLICATES = [];
/**
 * What may end below the nearest box clipping it, where that box doesn't scroll (`findCutOffContent`), each with why:
 * `{ selector: '[aria-label="Timeline"]', why: 'what makes it right' }`. None today.
 */
const CUT_OFF_ALLOWED = [];
/**
 * What may show a focus ring cut off by a box clipping it (`findClippedFocusRings`), each with why, as
 * `CUT_OFF_ALLOWED` is. None today.
 */
const CLIPPED_RING_ALLOWED = [];
/** Long enough for a slow CI machine; waits end as soon as what they wait for shows. */
const TIMEOUT_MS = 15_000;
const VIEWPORT = { width: 1400, height: 880 };
/**
 * A screenshot of every step locally, for a person or an agent to look at; on CI only the failed step's, the only one
 * the job keeps (its artifact is uploaded when it fails): taking each costs about a tenth of the run.
 */
const SHOTS_OF_EVERY_STEP = process.env.CI !== 'true';

const projectFolder = fileURLToPath(new URL('../..', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'uvcs-e2e-'));
// One folder per checkout, emptied as a run starts: runs in other worktrees at the same time (parallel agents) empty
// only their own. It sits in `UVCS_E2E_SHOTS` when set (CI's, kept when the run fails), never emptied itself.
const checkoutHash = createHash('sha1').update(projectFolder).digest('hex').slice(0, 8);
const shotsParent = process.env.UVCS_E2E_SHOTS || join(tmpdir(), 'uvcs-e2e-shots');
const shots = join(shotsParent, `${basename(projectFolder)}-${checkoutHash}`);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const workspace = join(temp, 'demo');
const cmLog = join(temp, 'cm.log');
// Holds the server whose session ended, while one has (`fakeCm/signIn.cjs`): none to start with.
const signInFile = join(temp, 'sign-in');
const userData = join(temp, 'user-data');
createWorkspace(workspace);
// Light theme to start with, and Gravatar as on a first run: pictures off until asked. The run answers "Not now", so
// nothing leaves the machine.
const settingsFile = join(userData, 'settings.json');
mkdirSync(userData);
writeFileSync(settingsFile, JSON.stringify({ theme: 'light' }));

const app = await electron.launch({
  args: ['.', `--user-data-dir=${userData}`],
  cwd: projectFolder,
  timeout: TIMEOUT_MS,
  env: {
    ...process.env,
    UVCS_CM_PATH: fakeCmExecutable(temp),
    UVCS_FAKE_WORKSPACE: workspace,
    UVCS_FAKE_CM_LOG: cmLog,
    UVCS_FAKE_CM_SIGN_IN: signInFile,
    // Its windows show but never take the focus (`windowsStayInBackground`).
    UVCS_BACKGROUND_WINDOWS: '1',
    // The official client's config folder, read by the first-run import (`plasticConfigFolder`): an empty one.
    PLASTIC_HOME: join(temp, 'plastic4'),
  },
});
const errors = [];
const window = await app.firstWindow();
window.setDefaultTimeout(TIMEOUT_MS);
window.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
window.on('console', (message) => message.type() === 'error' && errors.push(`console.error: ${message.text()}`));
const browserWindow = await app.browserWindow(window);
// The window's real size as well as the page's: a screenshot copies the real view (`capture`), which a frame's borders
// (Windows, a Linux desktop) or a small screen would otherwise leave smaller than the page laid out.
await browserWindow.evaluate((shown, size) => shown.setContentSize(size.width, size.height), VIEWPORT);
await window.setViewportSize(VIEWPORT);
// Reduced motion: the app's durations are zero (`--duration-*`), so no step waits for a view's entrance or a dialog's,
// and the cut-off check measures boxes where they rest. Only loops (spinners) still move, and nothing waits on them.
await window.emulateMedia({ reducedMotion: 'reduce' });

const main = window.getByRole('main');
let shotNumber = 0;
/** Saves what the page shows, without needing the window drawn on screen (scripts/e2e/README.md). */
async function screenshot(name) {
  await withTimeout(capture(name), TIMEOUT_MS, `screenshot ${name}`);
}

async function capture(name) {
  await window.evaluate(() => new Promise((rendered) => requestAnimationFrame(() => requestAnimationFrame(() => rendered()))));
  const viewport = window.viewportSize();
  const png = await browserWindow.evaluate(async (shown, area) => (await shown.webContents.capturePage(area)).toPNG().toString('base64'), { x: 0, y: 0, ...viewport });
  writeFileSync(join(shots, `${String(++shotNumber).padStart(2, '0')}-${name}.png`), Buffer.from(png, 'base64'));
}

/** `promise`, or a failure naming `what` once `ms` pass: an `evaluate` has no timeout, and a wedged page never answers. */
async function withTimeout(promise, ms, what) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}: no answer after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Resolves once `condition` holds, checked every 50 ms: for what only the disk shows, outside any page. */
async function until(condition) {
  while (!condition()) await new Promise((resolve) => setTimeout(resolve, 50));
}

/** The fake `cm`'s log so far: the commands it ran and where each step started (`readCommandLog`). */
function commandLog() {
  return existsSync(cmLog) ? readCommandLog(readFileSync(cmLog, 'utf8')) : [];
}

// `checkVisibility()` (`settled`) takes an element laid out with `display: contents` for hidden: no loader may use it.
const LOADING = 'main [aria-busy="true"], main [aria-label="Loading"]';

/**
 * Waits until nothing shown is loading (skeletons and spinners say `Loading`). Only what shows: a view left while it
 * loaded stays mounted, hidden by its `Activity` (`MOUNTED_VIEWS`), with its effects stopped, so it shows its skeleton
 * until it is shown again and reads its data then. If something still is when the wait gives up, the failure names it
 * (`stillLoading`): a run that fails now and then can be read only from its output.
 */
async function settled() {
  try {
    await window.waitForFunction((loading) => ![...document.querySelectorAll(loading)].some((element) => element.checkVisibility()), LOADING);
  } catch (error) {
    const loading = await withTimeout(window.evaluate(stillLoading, LOADING), TIMEOUT_MS, 'what is still loading').catch((reason) => [reason.message]);
    throw new Error(`${error.message.split('\n')[0]}\nStill loading:\n  ${loading.join('\n  ')}`, { cause: error });
  }
}

/**
 * Runs in the page: each element still loading, as its tag, role, label and whether it is shown, with the nearest
 * landmark and heading around it, so a failure says which view (shown, or kept hidden in an `Activity`) waits on what.
 */
function stillLoading(loading) {
  const describe = (element) => {
    const attributes = ['role', 'aria-label', 'aria-busy', 'class'].map((name) => element.getAttribute(name) && `${name}="${element.getAttribute(name)}"`);
    return `<${element.tagName.toLowerCase()} ${attributes.filter(Boolean).join(' ')}>`;
  };
  const headingAround = (element) => {
    for (let node = element; node; node = node.parentElement) {
      const heading = node.querySelector('h1, h2, h3, [role="heading"]');
      if (heading) return heading.textContent.trim().slice(0, 60);
    }
    return '(no heading)';
  };
  return [...document.querySelectorAll(loading)].map((element) => {
    const region = element.closest('aside, section, [role="region"], [role="dialog"], main');
    const shown = element.checkVisibility() ? 'shown' : 'hidden';
    return `${describe(element)} ${shown}, in ${region ? describe(region) : '(no region)'} under "${headingAround(element)}"`;
  });
}

/** The kinds of page a step saw shown (`pageShown`); each of `PAGES` must be among them once the run ends. */
const pagesShown = new Set();

/** Waits for a page of `kind` to show in the window (`data-page`, `PageFrame`): only a page shown counts as reached. */
async function pageShown(kind) {
  await main.locator(`[data-page="${kind}"]`).filter({ visible: true }).first().waitFor();
  pagesShown.add(kind);
}

/** Leaves the page shown for the view under it, by the breadcrumb's way back (`Breadcrumb`), and waits for the view. */
async function backTo(view) {
  await main.locator('[data-page]').filter({ visible: true }).getByRole('button', { name: view, exact: true }).click();
  await main.getByRole('heading', { level: 1, name: view, exact: true }).waitFor();
}

/**
 * Waits until `page` reads, changes and waits to read nothing (`markReadsInFlight`), and still doesn't two frames
 * later, once what the last answer showed has asked for what it needs: each command logged then belongs to the step
 * that sent it. A step waits on every window it opened before closing it.
 */
async function readsSettled(page = window) {
  const idle = page.waitForFunction(
    () =>
      new Promise((answer) => {
        const idle = () => document.documentElement.dataset.reading === 'false';
        const idleBefore = idle();
        requestAnimationFrame(() => requestAnimationFrame(() => answer(idleBefore && idle())));
      }),
  );
  await withTimeout(idle, TIMEOUT_MS, 'reads still in flight');
}

/**
 * Runs a step, its start written to the fake `cm`'s log so the duplicate check (`duplicateReport`) counts each step's
 * commands apart. `rereads` names what, in the step, reads again on purpose (an operation, a refresh): its commands
 * aren't checked. `leave` puts the window back for the steps after it (leaves the page the step opened), after the
 * screenshot, which shows what the step opened.
 */
async function step(name, run, { rereads, leave } = {}) {
  appendFileSync(cmLog, `${JSON.stringify({ step: name, rereads })}\n`);
  try {
    await run();
    await readsSettled();
    await nothingCutOff();
    await focusRingsWhole();
    if (SHOTS_OF_EVERY_STEP) await screenshot(name.toLowerCase().replaceAll(' ', '-'));
    if (leave) {
      await leave();
      await readsSettled();
    }
    console.log(`ok    ${name}`);
  } catch (error) {
    // Playwright's call log, under the message's first line, says what the step was doing when it gave up: a run that
    // fails now and then can be read only from its output.
    console.error(`FAIL  ${name}\n${error.message}`);
    await screenshot(`FAILED-${name.toLowerCase().replaceAll(' ', '-')}`).catch(() => {});
    throw new Error(`${name}: ${error.message.split('\n')[0]}`);
  }
}

/** Fails the step when something shown in `page` can't be reached: cut off where nothing scrolls (`findCutOffContent`). */
async function nothingCutOff(page = window) {
  const cutOff = await withTimeout(page.evaluate(findCutOffContent, cutOffArguments(CUT_OFF_ALLOWED, LOADING)), TIMEOUT_MS, 'the cut-off check');
  if (cutOff.length > 0) throw new Error(`Cut off where nothing scrolls (scripts/e2e/README.md "Cut-off content"):\n  ${cutOff.join('\n  ')}`);
}

/** Fails the step when a control shown in `page` would show its keyboard focus ring cut off (`findClippedFocusRings`). */
async function focusRingsWhole(page = window) {
  const clipped = await withTimeout(findClippedFocusRings(page, CLIPPED_RING_ALLOWED), TIMEOUT_MS, 'the focus ring check');
  if (clipped.length > 0) throw new Error(`Focus rings cut off (scripts/e2e/README.md "Cut-off focus rings"):\n  ${clipped.join('\n  ')}`);
}

const started = Date.now();
try {
  const workspaceOnHome = window.getByRole('region', { name: 'All workspaces' }).getByRole('button', { name: /^demo / });
  await step('Home', () => workspaceOnHome.waitFor());
  await step('The palette on the home screen', async () => {
    // No place is shown: it searches commands only, and nothing in it may ask for the window's place.
    await window.keyboard.press('ControlOrMeta+K');
    await window.getByRole('dialog').getByRole('combobox').waitFor();
    await window.keyboard.press('Escape');
    await window.getByRole('dialog').waitFor({ state: 'detached' });
  });
  await step("A Unity organization's page", async () => {
    const sidebar = window.getByRole('navigation');
    await sidebar.getByRole('button', { name: /^studio/ }).click();
    await main.getByRole('heading', { level: 1, name: 'studio', exact: true }).waitFor();
    await settled();
    await sidebar.getByRole('button', { name: /^Home/ }).click();
    await workspaceOnHome.waitFor();
  });
  await step('Open workspace', async () => {
    await workspaceOnHome.click();
    await window.getByRole('banner').getByRole('button', { name: 'Switch workspace' }).waitFor();
  });
  await step('Profile pictures question', async () => {
    // Changesets show their owners, named by email addresses: the first people the window shows.
    await window.getByRole('navigation').getByRole('button', { name: /^Changesets( \d+)?$/ }).click();
    const question = window.getByRole('alert').filter({ hasText: 'Show profile pictures?' });
    await question.getByRole('button', { name: 'Not now' }).click();
    await question.waitFor({ state: 'detached' });
  });
  for (const view of VIEWS) {
    await step(view, async () => {
      // A view's button may carry a count (`Changes 2`).
      await window.getByRole('navigation').getByRole('button', { name: new RegExp(`^${view}( \\d+)?$`) }).click();
      await main.getByRole('heading', { level: 1, name: view, exact: true }).waitFor();
      await settled();
    });
  }
  // The workspace's real watch, in either build: on Windows and macOS the native watch in its own process, with the
  // binary the build carries (main-process.md "Watching a workspace"). A watch that failed to start would leave the
  // workspace partly watched without a word anywhere else. The folder is there from the start, two levels down: the
  // step makes one change, a file, which the fallback's watch of the top folder can't see.
  await step('A file saved deep in the workspace refreshes Changes on its own', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Changes( \d+)?$/ }).click();
    await main.getByRole('heading', { level: 1, name: 'Changes', exact: true }).waitFor();
    await readsSettled();
    const statusReads = () => commandLog().filter((line) => line.args?.[0] === 'status').length;
    const before = statusReads();
    writeFileSync(join(workspace, WATCHED_FOLDER, 'saved.txt'), 'saved');
    await withTimeout(until(() => statusReads() > before), TIMEOUT_MS, 'a refresh for the file saved two folders deep');
  }, { rereads: 'the refresh the saved file causes' });
  await step('Branches between two picked days', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Branches( \d+)?$/ }).click();
    await main.getByRole('button', { name: 'Any time', exact: true }).click();
    await window.getByRole('dialog').getByRole('menuitemradio', { name: 'Custom dates…' }).click();
    const picker = window.getByRole('dialog', { name: 'Custom dates' });
    await picker.getByRole('radio', { name: 'Between dates' }).click();
    // Over Any time the dialog opens a month back, every day in reach: the From field turns the calendar to it, and its
    // first day starts the range. Today ends it, a month on unless that is the same month.
    await picker.getByRole('button', { name: /^From/ }).click();
    await picker.getByRole('grid').getByRole('button').filter({ hasText: /^1$/ }).click();
    const nextMonth = picker.getByRole('button', { name: 'Next month' });
    if (await nextMonth.isEnabled()) await nextMonth.click();
    await picker.getByRole('grid').locator('[aria-current="date"]').click();
    await picker.getByRole('button', { name: 'Show', exact: true }).click();
    await main.getByRole('button', { name: /^[A-Z][a-z]{2} 1(, \d{4})? – / }).waitFor();
    await settled();
  }, {
    // Back to every branch, which the steps after it look for.
    leave: async () => {
      await main.getByRole('button', { name: /^[A-Z][a-z]{2} 1(, \d{4})? – / }).click();
      await window.getByRole('dialog').getByRole('menuitemradio', { name: 'Any time' }).click();
      await main.getByRole('button', { name: 'Any time', exact: true }).waitFor();
    },
  });
  await step("A merge request's conversation", async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Merge requests( \d+)?$/ }).click();
    // The row's title: the details panel names the selected row too.
    await main.getByRole('row').getByText('Review player movement', { exact: true }).dblclick();
    await pageShown('codeReview');
    await main.getByRole('tab', { name: /^Conversation/ }).waitFor();
    await settled();
  });
  await step('The larger comment editor over the page', async () => {
    // Its button, from the new comment's field: the panel must be what a press at its middle reaches, never the dimmed
    // backdrop over it (a stacking context around the views once kept the panel under it).
    const field = main.locator('[data-comment-field]').filter({ has: window.getByRole('textbox', { name: 'New comment' }) });
    await field.getByRole('textbox').click();
    await field.getByRole('button', { name: 'Write in a larger editor' }).click();
    const panel = window.locator('[data-open="overlay"]');
    await panel.waitFor();
    const onTop = await panel.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
    if (!onTop) throw new Error('The larger editor is under its backdrop: a press on it reaches something else');
    await window.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
  });
  await step("A merge the server's merge rules refuse", async () => {
    // The fake's server merges only reviewed branches: the merge page says so and opens the request back.
    await main.getByRole('button', { name: 'Merge into main…' }).click();
    await main.getByText('This server merges into main only reviewed branches').waitFor();
    await main.getByRole('button', { name: 'Open merge request' }).click();
    await main.getByRole('tab', { name: /^Conversation/ }).waitFor();
    await settled();
  });
  await step('A merge with conflicts', async () => {
    // The merge page laid out with real content, which no unit test lays out: a list longer than the window, a conflict,
    // a diff. Into another branch on the server, as the workspace has changes, which a merge into it waits for. The
    // fake's merge (`fakeCm/merge.cjs`) has a conflict to decide, one that merges by itself and 30 changes to apply.
    // Closed without merging: nothing is checked in.
    await window.getByRole('navigation').getByRole('button', { name: /^Branches( \d+)?$/ }).click();
    await main.getByRole('row').filter({ hasText: 'task-002' }).first().click({ button: 'right' });
    await window.getByRole('menuitem', { name: 'Merge to another branch on the server…' }).click();
    await window.getByRole('dialog').getByRole('option', { name: /task-001/ }).click();
    // The refused merge of the step before is still the one in progress.
    await window.getByRole('dialog').getByRole('button', { name: 'Start another merge' }).click();
    await pageShown('merge');
    // The conflict that merges by itself, the one to decide, and a change to apply.
    await main.getByText('Sky.cs', { exact: true }).first().click();
    await main.getByText('float exposure = 1.5f;').first().waitFor();
    await main.getByText('Sun.cs', { exact: true }).first().click();
    await main.getByText('float intensity = 1.2f;').first().waitFor();
    await main.getByText('Probe01.asset', { exact: true }).first().click();
    await main.getByText('m_Name: Probe01').first().waitFor();
    await settled();
  }, {
    leave: async () => {
      await main.getByRole('button', { name: 'Close merge' }).click();
      await window.getByRole('dialog').getByRole('button', { name: 'Close merge' }).click();
      await main.locator('[data-page="merge"]').waitFor({ state: 'detached' });
    },
  });
  // The history and the repository at a changeset: pages no other step opens (`PAGES`).
  await step("A file's history", async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Changes( \d+)?$/ }).click();
    await main.getByText('src/player.cs', { exact: true }).filter({ visible: true }).first().click({ button: 'right' });
    await window.getByRole('menuitem', { name: 'View history' }).click();
    await pageShown('history');
    // Its one revision, the one the workspace loaded (`fakeCm/history.cjs`).
    await main.getByText('Player jumps').first().waitFor();
    await settled();
  }, { leave: () => backTo('Changes') });
  await step('The repository at a changeset', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Changesets( \d+)?$/ }).click();
    // Found by the view's filter: the list is longer than the window and draws only the rows on screen.
    await main.getByRole('textbox', { name: 'Filter changesets' }).fill('Player runs');
    await main.getByRole('row').filter({ hasText: 'Player runs' }).first().click({ button: 'right' });
    await window.getByRole('menuitem', { name: 'Browse repository at this changeset' }).click();
    await pageShown('browseRepository');
    await main.getByText('README.md', { exact: true }).first().waitFor();
    await settled();
  }, {
    leave: async () => {
      await backTo('Changesets');
      await main.getByRole('textbox', { name: 'Filter changesets' }).fill('');
    },
  });
  await step('Branch Explorer timeline', async () => {
    // From another view its shortcut opens the Branch Explorer with the timeline shown.
    await window.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+T' : 'Alt+Shift+T');
    await main.getByRole('heading', { level: 1, name: 'Branch Explorer', exact: true }).waitFor();
    await main.getByRole('img', { name: 'Timeline' }).waitFor();
    await main.getByRole('img', { name: 'Timeline' }).click();
    await main.getByRole('button', { name: 'Hide timeline' }).click();
    await main.getByRole('img', { name: 'Timeline' }).waitFor({ state: 'detached' });
  });
  await step('Diff', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Changes( \d+)?$/ }).click();
    // Visible only: the views shown lately stay mounted, hidden, and may name the same file (`mountedViews`).
    await main.getByText('src/player.cs', { exact: true }).filter({ visible: true }).first().click();
    // A line only the edited side of the fixture's file has.
    await main.getByText('void Jump() { }').first().waitFor();
  });
  await step('Find in files, as one types', async () => {
    await main.getByRole('button', { name: 'Find in files' }).filter({ visible: true }).first().click();
    const pane = main.getByRole('search', { name: 'Find in files' });
    await pane.getByRole('textbox', { name: 'Text to find' }).fill('Jump');
    // Searched once typing paused, every line matched in the worker thread the build bundles (`matchWorker`).
    await pane.getByText('void Jump() { }').first().waitFor();
    await pane.getByRole('button', { name: 'Close' }).click();
  });
  await step('Model diff', async () => {
    await main.getByText('Assets/crate.obj', { exact: true }).first().click();
    // The 3D view, and what changed in it: the fixture renamed the crate's material slot.
    await main.getByLabel('3D view of the model').waitFor();
    await main.getByRole('region', { name: 'What changed' }).waitFor();
  });
  await step('The .meta of a binary file', async () => {
    await main.getByText('Assets/hurt.wav', { exact: true }).first().click();
    await main.getByText('Binary file', { exact: true }).waitFor();
    await main.getByRole('button', { name: '.meta', exact: true }).click();
    await main.getByText('loadInBackground: 1').first().waitFor();
  });
  await step('A diff in a new window', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Changesets( \d+)?$/ }).click();
    await main.getByRole('button', { name: 'Open diff' }).click();
    const opened = app.waitForEvent('window');
    await main.getByRole('button', { name: 'Open in new window' }).click();
    const pageWindow = await opened;
    await pageWindow.emulateMedia({ reducedMotion: 'reduce' });
    pageWindow.on('pageerror', (error) => errors.push(`page window pageerror: ${error.message}`));
    pageWindow.on('console', (message) => message.type() === 'error' && errors.push(`page window console.error: ${message.text()}`));
    // The diff moved: its window shows it, with its one option, and this window is back on the list.
    await pageWindow.getByRole('button', { name: 'Follow selection' }).waitFor({ timeout: TIMEOUT_MS });
    await pageWindow.getByText('src/player.cs', { exact: true }).first().waitFor({ timeout: TIMEOUT_MS });
    await main.getByRole('heading', { level: 1, name: 'Changesets', exact: true }).waitFor();
    await readsSettled(pageWindow);
    await nothingCutOff(pageWindow);
    await focusRingsWhole(pageWindow);
    await pageWindow.close();
  });
  await step('Permissions', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Branches( \d+)?$/ }).click();
    await main.getByRole('button', { name: 'More actions' }).click();
    await window.getByRole('menuitem', { name: 'Permissions…' }).click();
    const dialog = window.getByRole('dialog', { name: 'Permissions' });
    await dialog.getByRole('option', { name: /^Developers/ }).click();
    await dialog.getByRole('row', { name: /^Check in/ }).waitFor();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await dialog.waitFor({ state: 'detached' });
  });
  await step('Restore deleted files', async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Files( \d+)?$/ }).click();
    await main.getByRole('button', { name: 'Restore deleted files' }).click();
    const dialog = window.getByRole('dialog', { name: 'Restore deleted files' });
    await dialog.getByText('src/boss.cs', { exact: true }).waitFor({ timeout: TIMEOUT_MS });
    await nothingCutOff(window);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await dialog.waitFor({ state: 'detached' });
  });
  await step('Command palette', async () => {
    await window.keyboard.press('ControlOrMeta+K');
    await window.getByRole('dialog').getByRole('combobox').waitFor();
  });
  await step('A link pasted in the palette', async () => {
    // The official client's shape, as people paste what they were sent: it opens the changeset's diff.
    await window.keyboard.type('plastic://local/repos/demo/changesets/3/diff');
    await window.getByRole('dialog').getByRole('option', { name: /^Changeset 3/ }).click();
    await pageShown('diff');
    // Visible only: the views shown lately stay mounted, hidden, and may list the same file (`mountedViews`).
    await main.getByText('src/player.cs', { exact: true }).filter({ visible: true }).first().waitFor();
    await main.getByRole('button', { name: /^Copy link/ }).waitFor();
    await window.keyboard.press('ControlOrMeta+K');
    await window.getByRole('dialog').getByRole('combobox').waitFor();
  });
  await step('A session that ended', async () => {
    await window.keyboard.press('Escape');
    await window.getByRole('dialog').waitFor({ state: 'detached' });
    await window.getByRole('navigation').getByRole('button', { name: /^Branches( \d+)?$/ }).click();
    await main.getByRole('heading', { level: 1, name: 'Branches', exact: true }).waitFor();
    // The session ends: the next read runs into it, a check confirms it, and one screen covers the window.
    writeFileSync(signInFile, 'local');
    await main.getByRole('button', { name: /^Refresh/ }).click();
    const signInScreen = window.getByRole('heading', { name: 'Your session for the server on this computer ended' });
    await signInScreen.waitFor();
    if ((await signInScreen.count()) !== 1) throw new Error(`${await signInScreen.count()} sign-in screens`);
    // Covered, the place's shortcuts are off (going to a view, Refresh): the window stays on Branches, and asks the
    // server nothing.
    const before = commandLog().length;
    for (const key of ['5', '7', '8', 'R']) await window.keyboard.press(`ControlOrMeta+${key}`);
    await main.getByRole('heading', { level: 1, name: 'Branches', exact: true }).waitFor();
    if (await main.getByRole('heading', { level: 1, name: 'Changesets', exact: true }).isVisible()) throw new Error('a view shortcut ran while covered');
    const serverCommands = commandLog().slice(before).filter((line) => line.args && needsServer(line.args));
    if (serverCommands.length > 0) throw new Error(`server commands ran while signed out: ${serverCommands.map(({ args }) => args.join(' ')).join('; ')}`);
  });
  await step('Signed in again', async () => {
    writeFileSync(signInFile, '');
    await window.getByRole('button', { name: 'Check again' }).click();
    await window.getByRole('heading', { name: 'Your session for the server on this computer ended' }).waitFor({ state: 'detached' });
    await main.getByRole('heading', { level: 1, name: 'Branches', exact: true }).waitFor();
    await settled();
    // Signing in again runs the reads the ended session refused and refreshes the window: some may meet.
  }, { rereads: 'Check again' });
  await step('Explore a repository', async () => {
    await window.getByRole('button', { name: 'Home' }).first().click();
    await window.getByRole('navigation').getByRole('button', { name: /^This computer/ }).click();
    await window.getByRole('button', { name: /^Actions for / }).first().click();
    await window.getByRole('menuitem', { name: 'Explore', exact: true }).click();
    await main.getByRole('heading', { level: 1, name: 'Branch Explorer', exact: true }).waitFor();
    await window.getByRole('button', { name: 'Create workspace' }).waitFor();
    // Its graph read before the next step hides the view: hidden, it would show its skeleton until shown again.
    await settled();
  });
  for (const view of REPOSITORY_VIEWS) {
    await step(`${view} of a repository`, async () => {
      await window.getByRole('navigation').getByRole('button', { name: new RegExp(`^${view}( \\d+)?$`) }).click();
      await main.getByRole('heading', { level: 1, name: view, exact: true }).waitFor();
      await settled();
    });
  }
  await step("A repository's changeset diff, in a new window too", async () => {
    await window.getByRole('navigation').getByRole('button', { name: /^Changesets/ }).click();
    await main.getByRole('button', { name: 'Open diff' }).click();
    await main.getByText('src/player.cs', { exact: true }).first().waitFor();
    const opened = app.waitForEvent('window');
    await main.getByRole('button', { name: 'Open in new window' }).click();
    const pageWindow = await opened;
    await pageWindow.emulateMedia({ reducedMotion: 'reduce' });
    pageWindow.on('pageerror', (error) => errors.push(`repository page window pageerror: ${error.message}`));
    pageWindow.on('console', (message) => message.type() === 'error' && errors.push(`repository page window console.error: ${message.text()}`));
    await pageWindow.getByText('src/player.cs', { exact: true }).first().waitFor({ timeout: TIMEOUT_MS });
    await readsSettled(pageWindow);
    await nothingCutOff(pageWindow);
    await focusRingsWhole(pageWindow);
    await pageWindow.close();
    await window.keyboard.press('ControlOrMeta+K');
    await window.getByRole('dialog').getByRole('combobox').waitFor();
  });
  await step('Settings and dark theme', async () => {
    await window.keyboard.press('Escape');
    await window.getByRole('dialog').waitFor({ state: 'detached' });
    await window.getByRole('navigation').getByRole('button', { name: 'Settings' }).click();
    await window.getByRole('dialog', { name: 'Settings' }).getByRole('radio', { name: /^Dark/ }).click();
    await window.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  });
  await step('Settings › Keyboard: Esc stops recording keys, leaves Find by keys and never closes Settings', async () => {
    // Radix closes a dialog on Esc before the focused element sees it, unless that element takes Esc (`TAKES_ESCAPE`).
    const settings = window.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Keyboard' }).click();
    await settings.getByRole('button', { name: 'Change the keys of New branch' }).click();
    await settings.getByRole('button', { name: 'Press the new keys for New branch' }).waitFor({ timeout: TIMEOUT_MS });
    await window.keyboard.press('Escape');
    await settings.getByRole('button', { name: 'Change the keys of New branch' }).waitFor({ timeout: TIMEOUT_MS });
    // Esc in Find by keys empties the field, then goes back to finding by name, Settings still open.
    await settings.getByRole('button', { name: 'Find by keys' }).click();
    await window.keyboard.press('Alt+ArrowDown');
    await window.keyboard.press('Escape');
    await window.keyboard.press('Escape');
    await settings.getByRole('textbox', { name: 'Find a shortcut' }).waitFor({ timeout: TIMEOUT_MS });
  });
  await step('Settings › Issue tracker, with none connected', async () => {
    // Its empty state reads only the app's own file: no tracker is reached, and no keychain is asked.
    const settings = window.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Issue tracker' }).click();
    await settings.getByText('No sign-ins yet').waitFor({ timeout: TIMEOUT_MS });
    await settings.getByRole('button', { name: 'Add a sign-in' }).waitFor({ timeout: TIMEOUT_MS });
  });
} catch (error) {
  errors.push(error.message);
} finally {
  await app.close();
}

// "Not now" was saved as the user's answer, so the app never asks again. Checked only after a clean run: a step that
// failed already says what went wrong.
const savedSettings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {};
if (errors.length === 0 && (savedSettings.showGravatar !== false || savedSettings.gravatarChoiceAsked !== true)) {
  errors.push(`"Not now" wasn't saved: showGravatar ${savedSettings.showGravatar}, gravatarChoiceAsked ${savedSettings.gravatarChoiceAsked}`);
}

// Every kind of page a step opened. Only after a clean run: a step that failed stopped the ones after it.
if (errors.length === 0) {
  errors.push(...PAGES.filter((kind) => !pagesShown.has(kind)).map((kind) => `no step showed a page of kind ${kind}: open one with a step that waits for it (pageShown)`));
}

// Every command the fake couldn't answer, its `--format` separators made visible.
const log = commandLog();
const unknownCommands = log.filter((line) => line.args && !line.known);
errors.push(...unknownCommands.map(({ args }) => `the fake cm failed: ${readableCommandLine(args.join(' '))} (teach it: scripts/e2e/README.md)`));

// A server command sent twice within a step, unless a known duplicate (`KNOWN_DUPLICATES`). Only after a clean run: a
// step that failed may have left its reads half done.
if (errors.length === 0) {
  const { failures, unused } = duplicateReport(commandsByStep(log), KNOWN_DUPLICATES);
  errors.push(...failures.map(({ step, commandLine, cwd, times }) => `"${step}" sent the same server command ${times} times: ${readableCommandLine(commandLine)} (in ${cwd}; scripts/e2e/README.md "Duplicate server commands")`));
  for (const { command, why } of unused) console.warn(`warning: the known duplicate ${readableCommandLine(command)} didn't happen; remove it from KNOWN_DUPLICATES (${why})`);
}
console.log(`\n${VIEWS.length} views in ${((Date.now() - started) / 1000).toFixed(1)} s; screenshots in ${shots}`);
// Windows may hold cm.exe a moment after the app quits.
rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
if (errors.length > 0) {
  console.error(`\nFAILED:\n${errors.map((error) => `  ${error}`).join('\n')}`);
  process.exit(1);
}
console.log('Smoke test passed.');
