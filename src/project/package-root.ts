/**
 * Where a package is on disk (proposal 18), the one home of its layout: its root is the directory
 * holding `package.ista`, the nearest one at or above where the toolchain starts, as npm and Cargo
 * find theirs; with none, the starting directory is a root with no manifest. The root is `/pkg`:
 * its manifest is the module `/pkg/package`, and its lockfile, beside it, is no module at all. A
 * folder below the root holding a manifest of its own is another package, so none of its files is
 * a module of this one: not a source `ista check` finds, and not a module an import names.
 */

import { dirname, join, resolve, sep } from 'node:path';
import { projectModuleId } from '../compiler/program/module-ids.ts';
import { diskFiles, type ProjectFiles } from './project-files.ts';

/** The manifest's module, at a package's root, which names its file too. */
const manifestModule = 'package';

/** The lockfile's name, at the root package's root, which names its file too. */
const lockModule = 'package-lock';

/** The manifest's file, at a package's root. */
export const manifestFileName = `${manifestModule}.ista`;

/** The lockfile's file, at the root package's root. */
export const lockFileName = `${lockModule}.ista`;

/** A package's manifest, as a module of that package. */
export const rootManifest = projectModuleId(manifestModule);

/**
 * The root's lockfile, as the module the lock reader (packages/manifests.ts) loads it as; no import
 * path names it (file-loader.ts).
 */
export const rootLock = projectModuleId(lockModule);

/**
 * What a file under a package's root is to that package: one of its files, its lockfile, or a file
 * of another package nested in it, a folder between holding a manifest (`holdsManifest`).
 */
export function packageFileOf(
  file: string,
  root: string,
  holdsManifest: (directory: string) => boolean,
): 'own' | 'lockfile' | 'nested' {
  if (file === join(root, lockFileName)) {
    return 'lockfile';
  }
  for (let folder = dirname(file); folder.startsWith(`${root}${sep}`); folder = dirname(folder)) {
    if (holdsManifest(folder)) {
      return 'nested';
    }
  }
  return 'own';
}

/** Whether `directory` holds a manifest, among `files`. */
export function holdsManifestIn(files: ProjectFiles): (directory: string) => boolean {
  return (directory) => files.isFile(join(directory, manifestFileName));
}

/** The root of the package holding `directory`: the nearest directory holding a manifest. */
export function packageRootOf(directory: string, files: ProjectFiles = diskFiles): string {
  return manifestRootOf(directory, files) ?? resolve(directory);
}

/** The nearest directory at or above `directory` holding a manifest; undefined where none does. */
export function manifestRootOf(
  directory: string,
  files: ProjectFiles = diskFiles,
): string | undefined {
  const holdsManifest = holdsManifestIn(files);
  for (let current = resolve(directory); ; current = dirname(current)) {
    if (holdsManifest(current)) {
      return current;
    }
    if (dirname(current) === current) {
      return undefined;
    }
  }
}
