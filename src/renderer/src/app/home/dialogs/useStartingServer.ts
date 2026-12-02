import { useQuery } from '@tanstack/react-query';
import { useServerChoices } from '../../../components/ServerPicker';
import { startingServer } from '../../../components/serverChoices';
import { useSession } from '../../workspace/sessionStore';
import { workspaceInfoQuery } from '../../workspace/useWorkspace';
import { useHomeSection } from '../homeSectionStore';
import { serverAtHand } from './serverAtHand';

/** The server a new workspace starts on (`startingServer`), from where the window is (`serverAtHand`). */
export function useStartingServer(): string {
  const choices = useServerChoices();
  const place = useSession((state) => state.place);
  const homeSection = useHomeSection((state) => state.section);
  const workspacePath = useSession((state) => state.workspacePath ?? state.leftWorkspacePath);
  // Never read for this (`enabled: false`): only what the window already read about its workspace.
  const { data: info } = useQuery({ ...workspaceInfoQuery(workspacePath ?? ''), enabled: false });
  const workspaceServer = workspacePath ? info?.server : undefined;
  return startingServer(choices, serverAtHand({ place, homeSection, workspaceServer }));
}
