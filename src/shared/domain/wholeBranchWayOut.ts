/**
 * The sentence that ends a refusal of a partial workspace: downloading the whole branch makes it standard, and the
 * top bar's workspace menu offers that only on a branch (`downloadsWholeBranch`), so elsewhere it says to switch to a
 * branch first. The menu opens with a right-click, so the sentence says where to click.
 * `goal` starts the sentence: "To merge here".
 */
export function wholeBranchWayOut(goal: string, onBranch: boolean): string {
  const steps = onBranch ? 'download the whole branch' : 'switch to a branch, then download the whole branch';
  return `${goal}, ${steps}: right-click the workspace at the top of the window.`;
}
