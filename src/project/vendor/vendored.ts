/**
 * The copies the lock and `vendor/` give (proposal 18, Vendoring): where each lock entry's files
 * are on disk, and the graph's `Known` copies read there, for the resolver (packages/graph/) to
 * resolve the root's links over. This is the one home of where a vendored copy lies, which the
 * loader reads and the package manager writes (cli/commands/packages/vendoring/).
 *
 * - A lock entry's folder is derived from it (packages/hash.ts `packageFolderOf`): a fetched copy's
 *   in `vendor/`, a root's own `Path` package's where it lies, relative to the root.
 * - A copy whose folder holds no readable manifest, or that its driver doesn't admit, is left out,
 *   so resolving asks for it again (`needs`): the loader reports that as a lock that doesn't match,
 *   and the package manager fetches it. The loader admits what is there; the package manager only
 *   what still hashes to its entry, so `ista vendor` repairs what `ista verify` finds.
 */

import { join } from 'node:path';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import type { Known, KnownCopy } from '../../packages/graph/graph.ts';
import { packageFolderOf } from '../../packages/hash.ts';
import type { Lock, Locked } from '../../packages/lock.ts';
import { declaredManifest } from '../packages/manifests.ts';
import { diskFiles, type ProjectFiles } from '../project-files.ts';

/** Where `folder`, relative to `root` and written with `/`, lies on disk. */
export function folderPathOf(root: string, folder: string): string {
  return join(root, ...folder.split('/'));
}

/** The folder holding `locked`'s copy of the project at `root`, an absolute path. */
export function vendoredFolderOf(root: string, locked: Locked): string {
  return folderPathOf(root, packageFolderOf(locked));
}

/** Which lock entries a driver takes as known: the loader every one, the package manager fewer. */
type Admits = (copy: CopyPath, locked: Locked) => boolean;

const everyEntry: Admits = () => true;

/** The copies `lock` pins that `admits` takes, each with the manifest its folder holds. */
export function vendoredKnown(
  root: string,
  lock: Lock,
  files: ProjectFiles = diskFiles,
  admits: Admits = everyEntry,
): Known {
  const known = new Map<CopyPath, KnownCopy>();
  for (const [copy, locked] of lock) {
    const manifest = admits(copy, locked)
      ? declaredManifest(vendoredFolderOf(root, locked), files)
      : undefined;
    if (manifest !== undefined) {
      known.set(copy, { manifest, pinned: locked.source });
    }
  }
  return known;
}
