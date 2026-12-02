import { Download, RefreshCw, Settings2 } from 'lucide-react';
import type { SetupProblem } from '@shared/domain/setup';
import { api } from '../../api/client';
import { Button } from '../../ui/Button';
import { FoldedOutput } from '../../ui/FoldedOutput';
import { ScreenMessage } from '../../ui/ScreenMessage';
import { cmCommandLine } from './cmCommandLine';
import { CopyableCommand } from './CopyableCommand';
import { PLATFORM } from '../../lib/platform';
import { installGuidance } from './installGuidance';

interface SetupProblemScreenProps {
  problem: SetupProblem;
  checking: boolean;
  onRetry: () => void;
}

/**
 * Explains that `cm` has no configuration yet, instead of a trail of failing views: it can't work with any server, so
 * this takes the app's place (`Root` in `App.tsx`, on `useSetupCheck`).
 */
export function SetupProblemScreen({ problem, checking, onRetry }: SetupProblemScreenProps) {
  return (
    <ScreenMessage
      icon={<Settings2 size={26} />}
      tone="warning"
      title="Unity Version Control isn't set up yet"
      actions={
        <>
          <Button
            variant="primary"
            icon={<RefreshCw size={14} className={checking ? 'spinning' : undefined} />}
            onClick={onRetry}
            disabled={checking}
          >
            {checking ? 'Checking…' : 'Retry'}
          </Button>
          <Button icon={<Download size={14} />} onClick={() => void api.system.openExternal(installGuidance(PLATFORM).downloadUrl)}>
            Get the Unity Version Control app
          </Button>
        </>
      }
      footer={
        <>
          <CopyableCommand note={window.uvcs.platform === 'win32' ? 'Or set it up in PowerShell:' : 'Or set it up in a terminal:'} command={cmCommandLine(problem.cmPath, 'configure', window.uvcs.platform)} />
          <FoldedOutput output={`$ ${problem.commandLine}\n${problem.output}`} />
        </>
      }
    >
      <p>
        Unity Version Control needs to know who you are before it can work with a server. Sign in once with the Unity Version Control app, or set it
        up in a terminal, then retry.
      </p>
    </ScreenMessage>
  );
}
