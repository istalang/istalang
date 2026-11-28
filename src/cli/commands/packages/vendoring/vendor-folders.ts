/**
 * The `vendor/` folder of a root package (proposal 18, Vendoring), as the package manager writes,
 * checks and prunes it. A package folder's name (packages/hash.ts `packageFolderOf`) is an index,
 * never proof of what it holds: a folder already there is kept only when its vendored files
 * (package-files.ts) hash to what was fetched, and is written again otherwise, so `ista vendor`
 * repairs what `ista verify` reports. No folder is written through a symbolic link. A folder is
 * written beside its final place and renamed into it, so a failed write never leaves half a
 * package behind.
 *
 * `vendor/` is the package manager's alone: a prune deletes every package folder no lock entry
 * names, and any folder it empties. Its walk follows no symbolic link, so nothing outside
 * `vendor/` is ever deleted through one.
 */

import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { contentHash, type PackageFile, vendorFolderName } from '../../../../packages/hash.ts';
import { slashedPath } from '../../../../project/project-files.ts';
import { packageFilesIn } from '../../../../project/vendor/package-files.ts';
import { folderPathOf } from '../../../../project/vendor/vendored.ts';
import { PackageError } from './package-error.ts';

/** A package folder's name ends in `@<version>-<hash>`; no folder between holds an `@`. */
const packageFolderName = /@[^/]+-[0-9a-f]+$/u;

/** Vendors `files` at `folder` relative to `root`, in place of anything there. */
export function vendorPackage(root: string, folder: string, files: readonly PackageFile[]): void {
  refuseLinkedParents(root, folder);
  const target = folderPathOf(root, folder);
  const partial = `${target}.partial`;
  rmSync(partial, { recursive: true, force: true });
  for (const { path, bytes } of files) {
    const file = join(partial, ...path.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  rmSync(target, { recursive: true, force: true });
  renameSync(partial, target);
}

/** The package folders under `root`'s `vendor/`, relative to `root`, sorted. */
export function vendoredFolders(root: string): readonly string[] {
  const vendor = join(root, vendorFolderName);
  const found: string[] = [];
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const path = join(folder, entry.name);
        if (packageFolderName.test(entry.name)) {
          found.push(slashedPath(relative(root, path)));
        } else {
          walk(path);
        }
      }
    }
  };
  const stat = lstatSync(vendor, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink() === true) {
    throw new PackageError(`${vendor} is a symbolic link; vendor/ is a plain folder.`);
  }
  if (stat !== undefined) {
    walk(vendor);
  }
  return found.sort(compareOrdered);
}

/** Deletes every package folder under `vendor/` not in `kept`; returns those it deleted. */
export function pruneVendor(root: string, kept: ReadonlySet<string>): readonly string[] {
  const pruned = vendoredFolders(root).filter((folder) => !kept.has(folder));
  for (const folder of pruned) {
    const target = folderPathOf(root, folder);
    rmSync(target, { recursive: true, force: true });
    removeEmptyParents(dirname(target), join(root, vendorFolderName));
  }
  return pruned;
}

/** Refuses writing `folder` through a symbolic link on its way from `root`: `vendor/` included. */
function refuseLinkedParents(root: string, folder: string): void {
  let current = root;
  for (const part of folder.split('/').slice(0, -1)) {
    current = join(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink() === true) {
      throw new PackageError(`${current} is a symbolic link; vendor/ holds plain folders.`);
    }
  }
}

function removeEmptyParents(folder: string, vendor: string): void {
  for (let current = folder; current.startsWith(vendor); current = dirname(current)) {
    if (readdirSync(current).length > 0) {
      return;
    }
    rmdirSync(current);
  }
}

/**
 * The hash of the vendored files at `folder`, relative to `root`; undefined when it is missing, or
 * holds a symbolic link, which no hash a lock records can be of.
 */
export function vendoredHash(root: string, folder: string): string | undefined {
  const walked = isVendored(root, folder) ? packageFilesIn(folderPathOf(root, folder)) : undefined;
  return walked?.kind === 'vendored' ? contentHash(walked.value) : undefined;
}

/** Whether `folder`, relative to `root`, is there. */
export function isVendored(root: string, folder: string): boolean {
  return existsSync(folderPathOf(root, folder));
}
