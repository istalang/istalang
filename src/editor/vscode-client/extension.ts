/**
 * The extension's entry. Highlighting is declarative (package.json); this starts the client of
 * `ista lsp` (server-command.ts) for Istalang documents on disk, unsaved ones, and std modules.
 *
 * Std modules are compiled into the toolchain, so a definition that leads into one names a `std:`
 * URI that no file holds. A read-only content provider asks the server for its text
 * (`ista/source`); the URI ends in `.ista` (lsp/locations.ts), which marks the document as
 * Istalang before VS Code shows any of it, a definition's preview included.
 *
 * A hover's links run `ista.openLocation` (lsp/client-protocol.ts), the one command its Markdown
 * is trusted to run.
 *
 * Starting the server runs the workspace's own `ista`, so in a workspace the user hasn't trusted
 * the server waits for that trust (package.json `untrustedWorkspaces`). A changed `ista.server.path`
 * restarts it, one restart after another, so a run of edits leaves one server running. Every client
 * writes to one output channel, so restarts keep one log and a failed start or stop leaves nothing
 * behind: the client logs the failure there itself, and shows a failed start in a notification.
 */

import {
  commands,
  type ExtensionContext,
  type LogOutputChannel,
  Range,
  Uri,
  window,
  workspace,
} from 'vscode';
import { LanguageClient } from 'vscode-languageclient/node';
import { stdScheme } from '../../foundation/language/well-known/std-paths.ts';
import {
  type OpenLocationArguments,
  openLocationCommand,
  stdSourceRequest,
} from '../lsp/client-protocol.ts';
import { serverExecutable } from './server-command.ts';

const language = 'ista';
const serverPathSetting = 'ista.server.path';

/** The running client, which `deactivate` stops; VS Code awaits that stop, not a disposal. */
let client: LanguageClient | undefined;
/** The last restart asked for, which the next one, and `deactivate`, wait on; it never rejects. */
let restarted: Promise<void> = Promise.resolve();

export async function activate(context: ExtensionContext): Promise<void> {
  if (!workspace.isTrusted) {
    context.subscriptions.push(workspace.onDidGrantWorkspaceTrust(() => activate(context)));
    return;
  }
  const log = window.createOutputChannel('Istalang', { log: true });
  context.subscriptions.push(
    log,
    workspace.registerTextDocumentContentProvider(stdScheme, {
      provideTextDocumentContent: (uri) =>
        client?.sendRequest(stdSourceRequest, { uri: uri.toString() }),
    }),
    commands.registerCommand(openLocationCommand, openLocation),
    workspace.onDidChangeConfiguration((event) =>
      event.affectsConfiguration(serverPathSetting) ? restart(log) : undefined,
    ),
  );
  await restart(log);
}

export function deactivate(): Promise<void> {
  return restarted.then(stopClient);
}

/** Stops the client if it runs: one whose server failed to start throws on a stop. */
function stopClient(): Promise<void> | undefined {
  return client?.isRunning() === true ? client.stop() : undefined;
}

/**
 * Stops the running client, if any, then starts one of the server the settings name now, writing
 * to `log`, once the restart before has ended.
 */
function restart(log: LogOutputChannel): Promise<void> {
  const started = async () => {
    // A stop that failed or timed out the client has already logged; the new one replaces it.
    await stopClient()?.catch(() => undefined);
    const folder = workspace.workspaceFolders?.[0]?.uri.fsPath;
    const setting = workspace.getConfiguration().get<string>(serverPathSetting, '');
    client = new LanguageClient(language, 'Istalang', serverExecutable(setting, folder), {
      documentSelector: [
        { scheme: 'file', language },
        { scheme: 'untitled', language },
        { scheme: stdScheme, language },
      ],
      markdown: { isTrusted: { enabledCommands: [openLocationCommand] } },
      outputChannel: log,
    });
    // A failed start the client has already reported too; a later restart replaces it.
    await client.start().catch(() => undefined);
  };
  restarted = restarted.then(started);
  return restarted;
}

async function openLocation(...[uri, line, character]: OpenLocationArguments): Promise<void> {
  const at = new Range(line, character, line, character);
  await window.showTextDocument(Uri.parse(uri), { selection: at });
}
