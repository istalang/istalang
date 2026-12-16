/**
 * A stable sample of the conformance tree, for what costs too much to run over every file of it and
 * holds of each file alone: a quarter of a group's files, one at least, the first by the SHA-256 of
 * their names, so the sample stays put as files come and go, and every group keeps one.
 *
 * - The sweep formats a sample of each chapter's whole programs (../../sweep/checks/formatting.ts).
 * - Editor sweeps serve a project of a sample of each chapter's files, with every file of the tree
 *   they import (`sampledTree`): a server over the whole tree checks every module of it per sweep.
 * - The checker's and parser's edit sweeps edit each chapter's sample (`sampledByChapter`), each
 *   file a property's runs of its own.
 */

import { join } from 'node:path';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { compareOrdered } from '../../../src/foundation/language/values/order.ts';
import { moduleIdIn } from '../../../src/project/file-loader.test-kit.ts';
import { tempProject } from '../../../src/project/project.test-kit.ts';
import { loadProject } from '../../../src/project/project.ts';
import { type ConformanceFile, chapterOf, conformanceDirectory, conformanceFiles } from './tree.ts';

/** One in how many of a group's files a sample takes (the banner). */
const sampledOneIn = 4;

/** Of `names`, a group's, the sample (the banner). */
export function sampleOf(names: readonly string[]): ReadonlySet<string> {
  const byHash = names.toSorted((first, second) => compareOrdered(hashOf(first), hashOf(second)));
  return new Set(byHash.slice(0, Math.ceil(byHash.length / sampledOneIn)));
}

/** `text`'s SHA-256, in hex. */
function hashOf(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

/** Of `files`, the tree's, each chapter's sample, in their order. */
export function sampledByChapter<File extends { readonly name: string }>(
  files: readonly File[],
): readonly File[] {
  const sampled = new Set(
    [...Map.groupBy(files, ({ name }) => chapterOf(name)).values()].flatMap((chapterFiles) => [
      ...sampleOf(chapterFiles.map(({ name }) => name)),
    ]),
  );
  return files.filter(({ name }) => sampled.has(name));
}

/** A project of some of the tree's files, at their paths in it. */
export interface SampledTree {
  /** Its directory, ending in a separator. */
  readonly directory: string;
  readonly files: readonly ConformanceFile[];
}

/**
 * A temporary project of each chapter's sample of the tree's files and every file of the tree they
 * import, in path order: made once per test file, which removes it once done.
 */
export function sampledTree(): SampledTree {
  const { program } = loadProject(
    conformanceDirectory,
    sampledByChapter(conformanceFiles).map(({ name }) => join(conformanceDirectory, name)),
  );
  const files = conformanceFiles.filter(({ name }) =>
    program.modules.has(moduleIdIn(join(conformanceDirectory, name), conformanceDirectory)),
  );
  const directory = tempProject(Object.fromEntries(files.map(({ name, text }) => [name, text])));
  // Ending in a separator, as `conformanceDirectory` does, so a file's path is the two joined.
  return { directory: `${directory}/`, files };
}
