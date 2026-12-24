/**
 * A language server in memory, and a client speaking LSP to it over two streams, as an editor
 * would over a process's pipes. No maintained harness exists for this; the client is the protocol
 * connection the library itself is built on.
 *
 * Clients are shut down once their test file is done (test/teardowns.ts), so one server can serve
 * every test of a file, but for one a kit keeps for every file of its worker (`startedClient`): it
 * holds nothing outside the process, which ends it.
 * A client never sends `exit`, which would end the test's process, as the protocol has it end the
 * server's.
 *
 * An error the server logs fails every wait for diagnostics, with what it logged: a compiler bug
 * while diagnosing a module publishes nothing for it (diagnostics.ts), so the wait would otherwise
 * last until its test's limit and end without the stack naming the bug.
 */

import { PassThrough } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { beforeAll } from 'vitest';
import {
  type ClientCapabilities,
  type CompletionItem,
  type CompletionParams,
  CompletionRequest,
  createConnection,
  createProtocolConnection,
  type Diagnostic,
  DidChangeTextDocumentNotification,
  DidCloseTextDocumentNotification,
  DidOpenTextDocumentNotification,
  InitializedNotification,
  InitializeRequest,
  type InitializeResult,
  LogMessageNotification,
  MessageType,
  type ProtocolConnection,
  PublishDiagnosticsNotification,
  SemanticTokensRequest,
  ShutdownRequest,
  StreamMessageReader,
  StreamMessageWriter,
} from 'vscode-languageserver/node';
import { whenFileDone } from '../../../test/teardowns.ts';
import type { SideProgramRunner } from '../../definition/run/side-programs.ts';
import { addToGroup } from '../../foundation/structures/collections/groups.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { serveLanguage } from './server.ts';

/** A client connected to a server for the project at `root`. */
export interface TestClient {
  readonly connection: ProtocolConnection;
  readonly initialized: InitializeResult;
  readonly open: (uri: string, text: string) => Promise<void>;
  /** Replaces a document's whole text, as the server asks clients to send it. */
  readonly change: (uri: string, text: string) => Promise<void>;
  readonly close: (uri: string) => Promise<void>;
  /** The next diagnostics published for `uri` after this call. */
  readonly nextDiagnostics: (uri: string) => Promise<readonly Diagnostic[]>;
  /** The tokens a document's highlighting holds, at absolute positions, by their kinds' names. */
  readonly highlighted: (uri: string) => Promise<readonly HighlightedToken[]>;
  /** The items a completion request lists, whether the server answers with a list or an array. */
  readonly completed: (params: CompletionParams) => Promise<readonly CompletionItem[]>;
}

interface HighlightedToken {
  readonly line: number;
  readonly character: number;
  readonly length: number;
  readonly type: string;
}

/** A wait for the next diagnostics published for one document. */
interface DiagnosticsWait {
  readonly resolve: (diagnostics: readonly Diagnostic[]) => void;
  readonly reject: (error: Error) => void;
}

/**
 * The client `connect` makes before the tests of the calling file or `describe` block, which they
 * share: a test calls the function returned. Making it gets `timeout`, as a hook's work is its
 * tests'.
 */
export function sharedClient<Client extends TestClient>(
  connect: () => Promise<Client>,
  timeout?: number,
): () => Client {
  let client: Client | undefined;
  beforeAll(async () => {
    client = await connect();
  }, timeout);
  return () => client ?? unreachable('A shared client is read before its tests start.');
}

/**
 * Starts a server for the project at `root`, its constants' calls run on `sideRunner`, and connects
 * a client to it, which announces `capabilities`.
 */
export async function connectedClient(
  root: string,
  capabilities?: ClientCapabilities,
  sideRunner?: SideProgramRunner,
): Promise<TestClient> {
  const { client, stop } = await startedClient(root, capabilities, sideRunner);
  whenFileDone(stop);
  return client;
}

/** `connectedClient`, its server running until `stop`, whichever file is running. */
export async function startedClient(
  root: string,
  capabilities: ClientCapabilities = {},
  sideRunner: SideProgramRunner = testSideRunner,
): Promise<{ readonly client: TestClient; readonly stop: () => Promise<void> }> {
  const toServer = new PassThrough();
  const toClient = new PassThrough();
  serveLanguage(
    createConnection(new StreamMessageReader(toServer), new StreamMessageWriter(toClient)),
    root,
    sideRunner,
  );
  const connection = createProtocolConnection(
    new StreamMessageReader(toClient),
    new StreamMessageWriter(toServer),
  );
  const stop = async () => {
    await connection.sendRequest(ShutdownRequest.type);
    connection.dispose();
    toServer.end();
  };
  const waiting = new Map<string, DiagnosticsWait[]>();
  connection.onNotification(PublishDiagnosticsNotification.type, ({ uri, diagnostics }) => {
    for (const { resolve } of waiting.get(uri)?.splice(0) ?? []) {
      resolve(diagnostics);
    }
  });
  connection.onNotification(LogMessageNotification.type, ({ type, message }) => {
    if (type === MessageType.Error) {
      for (const { reject } of [...waiting.values()].flatMap((waits) => waits.splice(0))) {
        reject(new Error(message));
      }
    }
  });
  connection.listen();
  const initialized = await connection.sendRequest(InitializeRequest.type, {
    processId: null,
    rootUri: pathToFileURL(root).href,
    capabilities,
    workspaceFolders: null,
  });
  await connection.sendNotification(InitializedNotification.type, {});
  const versions = new Map<string, number>();
  const nextVersion = (uri: string) => {
    const version = (versions.get(uri) ?? 0) + 1;
    versions.set(uri, version);
    return version;
  };
  const client: TestClient = {
    connection,
    initialized,
    open: (uri, text) =>
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri, languageId: 'ista', version: nextVersion(uri), text },
      }),
    change: (uri, text) =>
      connection.sendNotification(DidChangeTextDocumentNotification.type, {
        textDocument: { uri, version: nextVersion(uri) },
        contentChanges: [{ text }],
      }),
    close: (uri) =>
      connection.sendNotification(DidCloseTextDocumentNotification.type, {
        textDocument: { uri },
      }),
    nextDiagnostics: (uri) =>
      new Promise((resolve, reject) => {
        addToGroup(waiting, uri, { resolve, reject });
      }),
    highlighted: async (uri) => {
      const tokens = await connection.sendRequest(SemanticTokensRequest.type, {
        textDocument: { uri },
      });
      const legend = initialized.capabilities.semanticTokensProvider?.legend.tokenTypes ?? [];
      return decoded(tokens?.data ?? [], legend);
    },
    completed: async (params) => {
      const reply = await connection.sendRequest(CompletionRequest.type, params);
      return Array.isArray(reply) ? reply : (reply?.items ?? []);
    },
  };
  return { client, stop };
}

/** Semantic tokens as LSP encodes them, five numbers each relative to the token before, decoded. */
function decoded(data: readonly number[], legend: readonly string[]): readonly HighlightedToken[] {
  const tokens: HighlightedToken[] = [];
  let line = 0;
  let character = 0;
  for (let index = 0; index < data.length; index += 5) {
    const [deltaLine = 0, deltaStart = 0, length = 0, type = 0] = data.slice(index, index + 4);
    line += deltaLine;
    character = deltaLine === 0 ? character + deltaStart : deltaStart;
    tokens.push({ line, character, length, type: legend[type] ?? '' });
  }
  return tokens;
}
