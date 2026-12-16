/**
 * Every corpus module and every std module open in one server, for properties over all of them
 * through the protocol. The corpus is a sample of the conformance tree, each chapter's with what it
 * imports (test/conformance/harness/sample.ts), as a project of its own, as `ista check` there sees
 * it; std modules are open under their `std:` URIs, as a client shows them when a definition leads
 * there.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sampledByChapter } from '../../../test/conformance/harness/sample.ts';
import {
  type ConformanceFile,
  conformanceDirectory,
  conformanceFiles,
} from '../../../test/conformance/harness/tree.ts';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import { parse, scan } from '../../compiler/parser/parse.ts';
import { type ModuleId, stdModuleId } from '../../compiler/program/module-ids.ts';
import type { Program } from '../../compiler/program/program.ts';
import type { SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import { createSourceText } from '../../foundation/text/source-text.ts';
import { moduleIdIn } from '../../project/file-loader.test-kit.ts';
import { sharedTempProject } from '../../project/project.test-kit.ts';
import { loadProject } from '../../project/project.ts';
import { stdModuleSources } from '../../stdlib/std-sources.ts';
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

/**
 * A client of a server for the corpus directory, with every document of `corpusDocuments` open,
 * shared by the tests of the calling file or `describe` block (`sharedClient`). It is ready once the
 * server published their diagnostics: it has checked the whole program then, so a test's first
 * request costs what it asks, not that check, which is long-limit work.
 */
export function sharedCorpusClient(): () => TestClient {
  return sharedClient(corpusClient, slowTestTimeout);
}

async function corpusClient(): Promise<TestClient> {
  const client = await connectedClient(corpus.directory);
  const diagnosed = Promise.all(corpusDocuments.map(({ uri }) => client.nextDiagnostics(uri)));
  await Promise.all(corpusDocuments.map(({ uri, text }) => client.open(uri, text)));
  await diagnosed;
  return client;
}

/** The corpus project as `ista check` loads it, which the corpus client's documents equal. */
export const corpusProgram: Program = projectProgramLoader(corpus.directory)(new Map(), undefined);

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
