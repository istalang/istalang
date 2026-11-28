/**
 * Where a package is on disk (proposal 18), the one home of its layout: its root is the directory
 * holding `package.ista`, the nearest one at or above where the toolchain starts, as npm and Cargo
 * find theirs; with none, the starting directory is a root with no manifest. The root is `/pkg`:
 * its manifest is the module `/pkg/package`, and its lockfile, beside it, is no module at all. A
 * folder below the root holding a manifest of its own is another package, so none of its files is
 * a module of this one: not a source `ista check` finds, and not a module an import names.
 */

import { dirname, join, resolve, sep } from 'node:path';
import { diskFiles, type ProjectFiles } from './project-files.ts';

/** The manifest's file, at a package's root. */
export const manifestFileName = 'package.ista';

/** The lockfile's file, at the root package's root. */
export const lockFileName = 'package-lock.ista';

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
  const start = resolve(directory);
  const holdsManifest = holdsManifestIn(files);
  for (let current = start; ; current = dirname(current)) {
    if (holdsManifest(current)) {
      return current;
    }
    if (dirname(current) === current) {
      return start;
    }
  }
}
