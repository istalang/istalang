/**
 * The language server: its projects, their open documents, and every feature over them.
 *
 * The connection is the app's to make (`ista lsp` makes it over standard input and output; tests
 * over streams in memory), so this module knows no transport. Each package is a project of its
 * own (served-projects.ts): a document belongs to the nearest manifest above its file, else to the
 * package of the client's first workspace folder, or of the directory the server runs in when the
 * client names none. The client
 * sends each document's whole text on every change: an edit is replaced, never applied, so the
 * workspace's texts can't drift from the editor's.
 */

import { fileURLToPath } from 'node:url';
import {
  type Connection,
  type InitializeParams,
  type ServerCapabilities,
  TextDocumentSyncKind,
} from 'vscode-languageserver/node';
import { memo } from '../../foundation/structures/memo/index.ts';
import { packageRootOf } from '../../project/package-root.ts';
import type { ProjectOptions } from '../../project/project.ts';
import { diagnosticsPublisher } from './diagnostics.ts';
import type { ServedProject } from './locations.ts';
import { completion } from './providers/completion.ts';
import { formatting } from './providers/edits/formatting.ts';
import { quickFixes } from './providers/edits/quick-fixes.ts';
import { hover } from './providers/hover.ts';
import { inlayHints } from './providers/inlay-hints.ts';
import { definition } from './providers/navigation/definition.ts';
import { references } from './providers/navigation/references.ts';
import { rename } from './providers/navigation/rename.ts';
import { documentSymbols } from './providers/outline/document-symbols.ts';
import { foldingRanges } from './providers/outline/folding-ranges.ts';
import type { Provider } from './providers/provider.ts';
import { semanticTokens } from './providers/semantic-tokens.ts';
import { signatureHelp } from './providers/signature-help.ts';
import { stdSource } from './providers/std-source.ts';
import { type ServedProjects, servedProjects } from './served-projects.ts';

const providers: readonly Provider[] = [
  documentSymbols,
  foldingRanges,
  semanticTokens,
  formatting,
  quickFixes,
  stdSource,
  definition,
  references,
  rename,
  hover,
  inlayHints,
  signatureHelp,
  completion,
];

/** Serves the language over `connection`, for the project the client opens, else `cwd`. */
export function serveLanguage(
  connection: Connection,
  cwd: string,
  sideRunner?: ProjectOptions['sideRunner'],
): void {
  connection.onInitialize((params) => {
    const projects = servedProjects(projectRootOf(params, cwd), sideRunner);
    syncDocuments(connection, projects);
    for (const provider of providers) {
      provider.register(connection, projects, params.capabilities);
    }
    const capabilities: ServerCapabilities = Object.assign(
      { textDocumentSync: TextDocumentSyncKind.Full },
      ...providers.map((provider) => provider.capabilities),
    );
    return { capabilities, serverInfo: { name: 'ista' } };
  });
  connection.listen();
}

/** The root of the package the client's first workspace folder lies in (package-root.ts), else `cwd`'s. */
function projectRootOf(params: InitializeParams, cwd: string): string {
  const uri = params.workspaceFolders?.[0]?.uri ?? params.rootUri;
  return packageRootOf(uri === undefined || uri === null ? cwd : fileURLToPath(uri));
}

/**
 * Keeps each project's texts as the client's, publishing a project's diagnostics after every
 * change to one of its documents, until shutdown.
 */
function syncDocuments(connection: Connection, projects: ServedProjects): void {
  const publishers = new WeakMap<ServedProject, ReturnType<typeof diagnosticsPublisher>>();
  const publisherOf = (project: ServedProject) =>
    memo(publishers, project, () => diagnosticsPublisher(connection, project));
  const write = (uri: string, text: string) => {
    const project = projects.of(uri);
    project.workspace.write(project.documents.moduleOf(uri), text);
    publisherOf(project).schedule();
  };
  connection.onDidOpenTextDocument(({ textDocument }) => {
    write(textDocument.uri, textDocument.text);
  });
  connection.onDidChangeTextDocument(({ textDocument, contentChanges }) => {
    const change = contentChanges.at(-1);
    if (change !== undefined) {
      write(textDocument.uri, change.text);
    }
  });
  connection.onDidCloseTextDocument(({ textDocument }) => {
    const project = projects.of(textDocument.uri);
    const module = project.documents.moduleOf(textDocument.uri);
    project.workspace.close(module);
    publisherOf(project).clear(module);
    publisherOf(project).schedule();
  });
  connection.onShutdown(() => {
    for (const project of projects.all()) {
      publisherOf(project).stop();
    }
  });
}
