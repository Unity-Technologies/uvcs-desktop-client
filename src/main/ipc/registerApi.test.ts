import { describe, expect, it, vi } from 'vitest';
import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { UvcsApi } from '@shared/api';
import { INVOKE_CHANNEL, type InvokeRequest, type InvokeResponse } from '@shared/ipc';
import { clipForLog, MAX_LOGGED_COMMAND_LINE, MAX_LOGGED_OUTPUT } from '@shared/clipForLog';
import type { SignInProblem } from '@shared/domain/signIn';
import { CmError } from '../cm/CmError';
import { CmSignInError } from '../cm/CmSignInError';
import { callerId, currentCaller } from './caller';
import { apiMethods } from './apiMethods';
import { EarlyCalls } from './EarlyCalls';
import { registerApi } from './registerApi';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));

type Handler = (event: IpcMainInvokeEvent, request: InvokeRequest) => Promise<InvokeResponse>;

const FAILED_COMMAND = { commandLine: 'cm switch br:/main/gone', exitCode: 1, output: 'Error: The branch does not exist.', logEntryId: 12 };

function window(id: number, destroyed = false): WebContents {
  return { id, isDestroyed: () => destroyed } as unknown as WebContents;
}

/** Registers `api` and returns how a window invokes it over the one channel. */
function served(api: Record<string, Record<string, (...args: never[]) => Promise<unknown>>>, early?: EarlyCalls) {
  vi.mocked(ipcMain.handle).mockClear();
  registerApi(api as unknown as UvcsApi, early);
  const [[channel, handler]] = vi.mocked(ipcMain.handle).mock.calls as unknown as [[string, Handler]];
  expect(channel).toBe(INVOKE_CHANNEL);
  return (method: string, args: unknown[] = [], sender = window(1)) => handler({ sender } as IpcMainInvokeEvent, { method, args });
}

describe('registerApi', () => {
  it('dispatches each area.method to its service with the arguments, and answers its value', async () => {
    const list = vi.fn(async (workspacePath: string, filter: object) => [workspacePath, filter]);
    const invoke = served({ branches: { list }, labels: { list: async () => [] } });

    expect(await invoke('branches.list', ['/wk', { limit: 5 }])).toEqual({ ok: true, value: ['/wk', { limit: 5 }] });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('answers an unknown method as a failure instead of throwing', async () => {
    const invoke = served({ branches: { list: async () => [] } });

    expect(await invoke('branches.drop')).toEqual({ ok: false, error: { message: 'Unknown API method branches.drop' } });
  });

  it('sends a failed cm command with the error, for the command log and the error details', async () => {
    const invoke = served({
      workspaces: {
        switchTo: async () => {
          throw new CmError('The branch does not exist.', FAILED_COMMAND);
        },
      },
    });

    expect(await invoke('workspaces.switchTo')).toEqual({ ok: false, error: { message: 'The branch does not exist.', command: FAILED_COMMAND } });
  });

  it('sends a command refused for a sign-in with the server and why, so the window shows its sign-in screen instead', async () => {
    const problem: SignInProblem = { kind: 'sessionEnded', server: 'acme@cloud', details: { commandLine: 'cm checkconnection acme@cloud', output: 'Error: The auth token expired. User: dev@acme.com.' } };
    const notRun = { commandLine: 'cm find branch', exitCode: -1, output: 'Not run: sign in to acme@cloud first.', logEntryId: 13 };
    const invoke = served({ branches: { list: async () => Promise.reject(new CmSignInError(problem, notRun)) } });

    expect(await invoke('branches.list')).toEqual({ ok: false, error: { message: 'Sign in to this server again to continue.', command: notRun, signIn: problem } });
  });

  it('sends a long failed command clipped as the command log clips it, the end of its output kept', async () => {
    const progress = Array.from({ length: 20_000 }, (_, i) => `Downloading Assets/file_${i}.png`).join('\n');
    const ending = 'The update operation detected conflicts.';
    const command = { ...FAILED_COMMAND, commandLine: `cm undo ${'Assets/file.png '.repeat(1_000)}`, output: `${progress}\n${ending}` };
    const invoke = served({ workspaces: { update: async () => Promise.reject(new CmError('Conflicts', command)) } });

    const answer = await invoke('workspaces.update');

    const sent = answer.ok ? undefined : answer.error.command;
    expect(sent?.commandLine).toBe(clipForLog(command.commandLine, MAX_LOGGED_COMMAND_LINE));
    expect(sent?.output).toBe(clipForLog(command.output, MAX_LOGGED_OUTPUT, 'ends'));
    expect(sent?.output.length).toBeLessThan(MAX_LOGGED_OUTPUT + 100);
    expect(sent?.output.endsWith(ending)).toBe(true);
    expect(sent?.logEntryId).toBe(FAILED_COMMAND.logEntryId);
  });

  it('sends any other failure as its message only', async () => {
    const invoke = served({
      a: { error: async () => Promise.reject(new TypeError('Cannot read properties of undefined')) },
      b: { thrown: async () => Promise.reject('plain text') },
    });

    expect(await invoke('a.error')).toEqual({ ok: false, error: { message: 'Cannot read properties of undefined' } });
    expect(await invoke('b.thrown')).toEqual({ ok: false, error: { message: 'plain text' } });
  });

  it('answers a call the main process made ahead of the page from that call, once', async () => {
    const info = vi.fn(async (workspacePath: string) => ({ workspacePath }));
    const api = { workspaces: { info } };
    const early = new EarlyCalls(apiMethods(api as unknown as UvcsApi), { schedule: () => {} });
    const invoke = served(api, early);

    early.start('workspaces.info', ['/wk']);

    expect(await invoke('workspaces.info', ['/wk'])).toEqual({ ok: true, value: { workspacePath: '/wk' } });
    expect(info).toHaveBeenCalledTimes(1);
    expect(await invoke('workspaces.info', ['/wk'])).toEqual({ ok: true, value: { workspacePath: '/wk' } });
    expect(info).toHaveBeenCalledTimes(2);
  });

  it('runs each call on behalf of the window that made it, across awaits', async () => {
    const invoke = served({
      windows: {
        whoAsked: async () => {
          await Promise.resolve();
          return [callerId(), currentCaller()?.id];
        },
      },
    });

    const [first, second] = await Promise.all([invoke('windows.whoAsked', [], window(3)), invoke('windows.whoAsked', [], window(4))]);

    expect(first).toEqual({ ok: true, value: [3, 3] });
    expect(second).toEqual({ ok: true, value: [4, 4] });
  });
});

describe('caller', () => {
  it('has no caller outside an API call, so window-only methods fail', () => {
    expect(currentCaller()).toBeUndefined();
    expect(() => callerId()).toThrow('This can only be asked from a window.');
  });

  it('sends nothing back to a window that closed during its call', async () => {
    const closed = window(5, true);
    const invoke = served({ system: { caller: async () => [currentCaller(), callerId()] } });

    expect(await invoke('system.caller', [], closed)).toEqual({ ok: true, value: [undefined, 5] });
  });
});
