/**
 * Every corpus module and every std module open in one server, for properties over all of them
 * through the protocol. The corpus is a sample of the conformance tree, each chapter's with what it
 * imports (test/conformance/harness/sample.ts), as a project of its own, as `ista check` there sees
 * it; std modules are open under their `std:` URIs, as a client shows them when a definition leads
 * there.
 *
 * Setting the corpus up, its program checked in process and again by the server, costs more than
 * most sweeps' own requests, so every editor sweep shares it: each registers its part of a slice of
 * one test file (`CorpusSweep`, editor-corpus.sweep.ts), never a file and a server of its own.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Diagnostic } from 'vscode-languageserver/node';
import { sampledByChapter } from '../../../test/conformance/harness/sample.ts';
import {
  type ConformanceFile,
  conformanceDirectory,
  conformanceFiles,
} from '../../../test/conformance/harness/tree.ts';
import type { Slice } from '../../../test/slices.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { parse, scan } from '../../compiler/parser/parse.ts';
import { type ModuleId, stdModuleId } from '../../compiler/program/module-ids.ts';
import type { Program } from '../../compiler/program/program.ts';
import type { SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import { createSourceText } from '../../foundation/text/source-text.ts';
import { moduleIdIn } from '../../project/file-loader.test-kit.ts';
import { sharedTempProject } from '../../project/project.test-kit.ts';
import { loadProject } from '../../project/project.ts';
import { stdModuleSources } from '../../stdlib/std-sources.ts';
import { Workspace } from '../language-service/workspace.ts';
import { projectDocuments } from './locations.ts';
import { projectProgramLoader } from './project-loader.ts';
import { connectedClient, sharedClient, type TestClient } from './server.test-kit.ts';

export interface OpenDocument {
  /** Its path in the conformance tree, or its std module's name: what a test is titled by. */
  readonly name: string;
  readonly uri: string;
  readonly text: string;
  /** The document parsed on its own, to state what the server must answer. */
  readonly tree: SyntaxTree;
}

/** The corpus project's documents, by which its client's URIs and modules read into each other. */
/** No document open: the corpus as it is on disk, one view of it for every test. */
const corpusNothingOpen = new Map();

/** A project of some of the conformance tree's files, at their paths in it. */
interface Corpus {
  /** Its directory, ending in a separator, as `conformanceDirectory` does. */
  readonly directory: string;
  readonly files: readonly ConformanceFile[];
}

/**
 * The corpus project: each chapter's sample of the tree's files and every file of the tree they
 * import, in path order, written once for the test file, which removes it once done.
 */
export const corpus: Corpus = sampledCorpus();

function sampledCorpus(): Corpus {
  const { program } = loadProject(
    conformanceDirectory,
    sampledByChapter(conformanceFiles).map(({ name }) => join(conformanceDirectory, name)),
  );
  const files = conformanceFiles.filter(({ name }) =>
    program.modules.has(moduleIdIn(join(conformanceDirectory, name), conformanceDirectory)),
  );
  const directory = sharedTempProject(
    Object.fromEntries(files.map(({ name, text }) => [name, text])),
  );
  return { directory: `${directory}/`, files };
}

export const corpusDocumentsOf = projectDocuments(corpus.directory, () => corpusNothingOpen);

/** Every corpus module, by its file's URI, then every std module, by its document's (`uriOf`). */
export const corpusDocuments: readonly OpenDocument[] = [
  ...corpus.files.map(({ name, text }) =>
    openDocument(name, pathToFileURL(`${corpus.directory}${name}`).href, text),
  ),
  ...Object.entries(stdModuleSources).map(([name, text]) =>
    openDocument(name, corpusDocumentsOf.uriOf(stdModuleId(name)), text),
  ),
];

function openDocument(name: string, uri: string, text: string): OpenDocument {
  const source = createSourceText(uri, text);
  return { name, uri, text, tree: parse(source, scan(source)) };
}

/** The corpus client: a client of `corpusDocuments` all open, with what opening them published. */
export interface CorpusClient extends TestClient {
  /** The diagnostics the server published for each document, by URI, once they were all open. */
  readonly opened: ReadonlyMap<string, readonly Diagnostic[]>;
}

/** An editor sweep: registers, against the slice's corpus client, the part of it `slice` runs. */
export type CorpusSweep = (slice: Slice, client: () => CorpusClient) => void;

/**
 * A client of a server for the corpus directory, with every document of `corpusDocuments` open,
 * shared by the tests of the calling file (`sharedClient`). It is ready once the server published
 * their diagnostics: it has checked the whole program then, so a test's first request costs what
 * it asks, not that check, which is long-limit work.
 */
export function sharedCorpusClient(): () => CorpusClient {
  return sharedClient(corpusClient, longTestTimeout);
}

async function corpusClient(): Promise<CorpusClient> {
  const client = await connectedClient(corpus.directory);
  const diagnosed = Promise.all(corpusDocuments.map(({ uri }) => client.nextDiagnostics(uri)));
  await Promise.all(corpusDocuments.map(({ uri, text }) => client.open(uri, text)));
  const published = await diagnosed;
  return {
    ...client,
    opened: new Map(corpusDocuments.map(({ uri }, index) => [uri, published[index] ?? []])),
  };
}

/**
 * A workspace over the corpus project, loaded as the server's loads it, which only `readEdited`
 * writes to, and writes back.
 */
const corpusWorkspace = new Workspace(projectProgramLoader(corpus.directory));

/**
 * The corpus project as the server loads it, which the corpus client's documents equal: the
 * workspace's, checked once for every sweep (check.ts memoizes).
 */
export const corpusProgram: Program = corpusWorkspace.program;

/** Whether every corpus module was diagnosed in the workspace, which edits' checkers take over from. */
let diagnosedWhole = false;

/**
 * What `read` finds in the corpus program once `module`'s text is `text`, driving the workspace a
 * server serves rather than the protocol; the text is written back after, `read` throwing or not.
 * The first call diagnoses the corpus whole, so each edit's checker takes over from it, as the
 * server's does once it has published.
 */
export function readEdited<T>(module: ModuleId, text: string, read: (program: Program) => T): T {
  if (!diagnosedWhole) {
    for (const each of corpusProgram.modules.keys()) {
      corpusWorkspace.diagnosticsOf(each);
    }
    diagnosedWhole = true;
  }
  const before = corpusWorkspace.openTexts.get(module);
  corpusWorkspace.write(module, text);
  try {
    return read(corpusWorkspace.program);
  } finally {
    if (before === undefined) {
      corpusWorkspace.close(module);
    } else {
      corpusWorkspace.write(module, before);
    }
  }
}

/** A document of `corpusDocuments` that `corpusProgram` holds, with its module and tree there. */
export interface ProgramDocument {
  readonly name: string;
  readonly uri: string;
  readonly module: ModuleId;
  readonly tree: SyntaxTree;
}

/**
 * Every document of `corpusDocuments` that `corpusProgram` holds: what a test states answers from.
 */
export const programDocuments: readonly ProgramDocument[] = corpusDocuments.flatMap(
  ({ name, uri }) => {
    const module = corpusDocumentsOf.moduleOf(uri);
    const tree = corpusProgram.modules.get(module)?.tree;
    return tree === undefined ? [] : [{ name, uri, module, tree }];
  },
);
