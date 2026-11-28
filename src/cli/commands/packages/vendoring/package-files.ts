/**
 * A package's vendored files (proposal 18, Vendoring), defined once, by one walk of its folder on
 * disk: its sources as `ista check` finds them (../../../../project/project.ts), tests left out,
 * plus its manifest and its license files. What is hashed when a package is fetched, what `ista
 * verify` hashes again, and what is copied into `vendor/` are all this walk's result, so the hash
 * always states the files the compiler loads.
 *
 * A package folder holds no symbolic link anywhere: a link could stand for any file outside it, and
 * would be loaded through while hashed as something else, so the walk refuses one. A fetched commit
 * is staged on disk first, only its plain files that the vendored set could hold, each under a path
 * every platform writes as given and no two that some platform folds into one, and then walked like
 * any folder, so what the hash covers is what the disk holds, the same on every platform.
 */

import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { testModuleSuffix } from '../../../../foundation/language/well-known/testing.ts';
import { isControlCharacter } from '../../../../foundation/text/code-points.ts';
import { contentHash, type PackageFile } from '../../../../packages/hash.ts';
import { sourceExtension } from '../../../../project/file-loader.ts';
import { manifestFileName } from '../../../../project/package-root.ts';
import { findSources } from '../../../../project/project.ts';
import { slashedPath } from '../../../../project/project-files.ts';
import { type FetchedCommit, symlinkMode, type TreeEntry } from './git.ts';
import { PackageError } from './package-error.ts';

/** A fetched package staged on disk: its vendored files and their hash, until disposed. */
export interface StagedPackage {
  readonly commit: string;
  readonly files: readonly PackageFile[];
  readonly hash: string;
  /** The folder it is staged in, for reading its manifest before it is vendored. */
  readonly folder: string;
  readonly dispose: () => void;
}

/** A license file's name, at a package's top: `LICENSE`, `LICENSE.md`, `COPYING`, … */
const licenseName = /^(?:licen[cs]e|copying|unlicense|notice)(?:[.-][^/]*)?$/iu;

const submoduleMode = '160000';

/** A name Windows keeps for a device, whatever its extension. */
const reservedName = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu;

/** A character some platform won't hold in a file name, or reads as more than a name; controls too. */
const unwritable = /[<>:"|?*\\]/u;

/** The vendored files of the package folder `folder`; refused when it holds a symbolic link. */
export function packageFilesIn(folder: string): readonly PackageFile[] {
  refuseLinks(folder);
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
  return [...paths].sort(compareOrdered).map((path) => ({
    path,
    bytes: readFileSync(join(folder, ...path.split('/'))),
  }));
}

/** The package in `dir` of `fetched`'s commit, staged and walked; refused as a PackageError. */
export function stagedPackage(fetched: FetchedCommit, dir: string): StagedPackage {
  const candidates = fetched
    .entries(dir)
    .filter((entry) => entry.mode !== submoduleMode && mayBeVendored(entry.path));
  refuseCollisions(candidates);
  const linked = candidates.find((entry) => entry.mode === symlinkMode);
  if (linked !== undefined) {
    throw new PackageError(
      `${linked.path} is a symbolic link; a package is vendored as plain files.`,
    );
  }
  const folder = mkdtempSync(join(tmpdir(), 'ista-package-'));
  try {
    const bytes = fetched.read(candidates.map((entry) => entry.object));
    for (const [index, entry] of candidates.entries()) {
      const target = join(folder, ...plainParts(entry.path));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes[index] ?? new Uint8Array());
    }
    const files = packageFilesIn(folder);
    if (!files.some(({ path }) => path === manifestFileName)) {
      throw new PackageError(`it has no ${manifestFileName}.`);
    }
    if (!files.some(({ path }) => licenseName.test(path))) {
      throw new PackageError('it has no license file.');
    }
    return {
      commit: fetched.commit,
      files,
      hash: contentHash(files),
      folder,
      dispose: () => rmSync(folder, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
}

/** Whether a file at `path` could be vendored: a source, or a top-level license file. */
function mayBeVendored(path: string): boolean {
  return path.endsWith(sourceExtension) || (!path.includes('/') && licenseName.test(path));
}

/**
 * Refuses two paths that some file system holds as one, alike but for case or Unicode
 * normalization: a package's content would then depend on the platform it was fetched on.
 */
function refuseCollisions(entries: readonly TreeEntry[]): void {
  const seen = new Map<string, string>();
  for (const { path } of entries) {
    const folded = path.normalize('NFC').toLowerCase();
    const other = seen.get(folded);
    if (other !== undefined) {
      throw new PackageError(`'${other}' and '${path}' are one file on some systems.`);
    }
    seen.set(folded, path);
  }
}

/** `path`'s parts; refused when one could leave the folder or names a file differently somewhere. */
function plainParts(path: string): readonly string[] {
  const parts = path.split('/');
  const plain = parts.every(
    (part) =>
      part !== '' &&
      part !== '.' &&
      part !== '..' &&
      !unwritable.test(part) &&
      ![...part].some(isControlCharacter) &&
      !part.endsWith('.') &&
      !part.endsWith(' ') &&
      !reservedName.test(part),
  );
  if (!plain) {
    throw new PackageError(`'${path}' is no path a package may hold.`);
  }
  return parts;
}

/** Refuses a symbolic link anywhere under `folder`, which is walked without following any. */
function refuseLinks(folder: string): void {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isSymbolicLink() || lstatSync(path).isSymbolicLink()) {
      throw new PackageError(`${path} is a symbolic link; a package is vendored as plain files.`);
    }
    if (entry.isDirectory()) {
      refuseLinks(path);
    }
  }
}
