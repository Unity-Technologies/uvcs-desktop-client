import { create } from 'zustand';
import { repositoryPlace, samePlace, workspacePathOf, workspacePlace, type Place } from '@shared/domain/place';

interface SessionStore {
  /** What the window shows: a workspace, or a repository explored without one; null on the home screen. */
  place: Place | null;
  /** The place's workspace: null on the home screen, and while exploring a repository without one. */
  workspacePath: string | null;
  /** The workspace this window last left for the home screen, which offers the way back to it; null if none. */
  leftWorkspacePath: string | null;
  /**
   * This visit of the place, unique: a new one when another place opens or after the home screen, the same while the
   * window opens the place it shows again (start-up, recents, the switcher). What its views download is kept for it
   * (`placeDownloadsScope`). Null on the home screen.
   */
  placeVisit: string | null;
  openWorkspace: (path: string) => void;
  /** Explores `repository` without a workspace (docs/features/explore-repository.md). */
  explore: (repository: string) => void;
  /** Back to the home screen, from a workspace or a repository explored. */
  goHome: () => void;
}

export const useSession = create<SessionStore>((set) => ({
  place: null,
  workspacePath: null,
  leftWorkspacePath: null,
  placeVisit: null,
  openWorkspace: (path) => set((state) => showing(state, workspacePlace(path))),
  explore: (repository) => set((state) => showing(state, repositoryPlace(repository))),
  goHome: () => set((state) => ({ ...showing(state, null), leftWorkspacePath: state.workspacePath ?? state.leftWorkspacePath })),
}));

function showing(state: Pick<SessionStore, 'place' | 'placeVisit'>, place: Place | null): Pick<SessionStore, 'place' | 'workspacePath' | 'placeVisit'> {
  const sameVisit = place !== null && state.place !== null && state.placeVisit !== null && samePlace(state.place, place);
  return { place, workspacePath: place && workspacePathOf(place), placeVisit: place === null ? null : sameVisit ? state.placeVisit : crypto.randomUUID() };
}
