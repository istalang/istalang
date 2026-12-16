/**
 * A package's vendored files (proposal 18, Vendoring), defined once, by one walk of its folder on
 * disk: its sources as `ista check` finds them (../project.ts), tests left out, plus its manifest
 * and its license files. What is hashed when a package is fetched, what `ista verify` hashes again,
 * what is copied into `vendor/`, and what the loader serves of a vendored copy are all this walk's
 * result, so the hash always states the files the compiler loads.
 *
 * A package folder holds no symbolic link anywhere: a link could stand for any file outside it, and
 * would be loaded through while hashed as something else. Where files are vendored, hashed or
 * verified (`packageFilesIn`), the walk finds none or refuses the folder, naming the link, for its
 * caller to report as it reports a refusal. The loader reads only which files are vendored
 * (`vendoredPathsIn`), from the kept scan: what a folder holds besides is `ista verify`'s to judge.
 */

import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { sourceExtension } from '../../foundation/language/names/source-files.ts';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { testModuleSuffix } from '../../foundation/language/well-known/testing.ts';
import type { PackageFile } from '../../packages/hash.ts';
import { slashedPath } from '../project-files.ts';
import { findSources } from '../sources.ts';

/** A license file's name, at a package's top: `LICENSE`, `LICENSE.md`, `COPYING`, … */
export const licenseName = /^(?:licen[cs]e|copying|unlicense|notice)(?:[.-][^/]*)?$/iu;

/** What a package folder vendors, or the symbolic link that keeps it from vendoring anything. */
type Walked<Value> =
  | { readonly kind: 'vendored'; readonly value: Value }
  | { readonly kind: 'linked'; readonly link: string };

/** The `/`-separated paths of the files the package folder `folder` vendors, sorted. */
export function vendoredPathsIn(folder: string): readonly string[] {
  const sources = findSources(folder, sourceExtension).filter(
    (file) => !file.endsWith(testModuleSuffix),
  );
  const tops = readdirSync(folder, { withFileTypes: true }).filter(
    (entry) => entry.isFile() && licenseName.test(entry.name),
  );
  const paths = new Set([
    ...sources.map((file) => slashedPath(relative(folder, file))),
    ...tops.map((entry) => entry.name),
  ]);
  return [...paths].sort(compareOrdered);
}

/** The vendored files of the package folder `folder`, their bytes read. */
export function packageFilesIn(folder: string): Walked<readonly PackageFile[]> {
  const link = linkIn(folder);
  if (link !== undefined) {
    return { kind: 'linked', link };
  }
  const files = vendoredPathsIn(folder).map((path) => ({
    path,
    bytes: readFileSync(join(folder, ...path.split('/'))),
  }));
  return { kind: 'vendored', value: files };
}

/** The first symbolic link under `folder`, walked without following any; undefined for none. */
function linkIn(folder: string): string | undefined {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isSymbolicLink() || lstatSync(path).isSymbolicLink()) {
      return path;
    }
    const inner = entry.isDirectory() ? linkIn(path) : undefined;
    if (inner !== undefined) {
      return inner;
    }
  }
  return undefined;
}
