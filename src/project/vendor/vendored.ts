/**
 * The copies the lock and `vendor/` give (proposal 18, Vendoring): where each lock entry's files
 * are on disk, and the graph's `Known` copies read there, for the resolver (packages/graph/) to
 * resolve the root's links over. This is the one home of the vendored layout, which the loader
 * reads and the package manager writes.
 *
 * - A fetched copy is in `vendor/<name>@<version>-<hash8>/` under the root (`vendorFolderOf`); a
 *   root's own `Path` package is in its folder, relative to the root, and isn't copied.
 * - A copy whose folder holds no readable manifest is left out, so resolving asks for it again
 *   (`needs`), which the loader reports as a lock that doesn't match.
 */

import { resolve } from 'node:path';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import type { Known, KnownCopy } from '../../packages/graph/graph.ts';
import { vendorFolderOf } from '../../packages/hash.ts';
import type { Lock, Locked } from '../../packages/lock.ts';
import { declaredManifest } from '../manifests.ts';
import { diskFiles, type ProjectFiles } from '../project-files.ts';

/** The folder holding `locked`'s copy of the project at `root`, an absolute path. */
export function vendoredFolderOf(root: string, locked: Locked): string {
  const { source } = locked;
  return source.kind === 'git'
    ? resolve(root, vendorFolderOf({ ...locked, source }))
    : resolve(root, source.dir);
}

/** The copies `lock` pins, each with the manifest its vendored folder holds. */
export function vendoredKnown(root: string, lock: Lock, files: ProjectFiles = diskFiles): Known {
  const known = new Map<CopyPath, KnownCopy>();
  for (const [copy, locked] of lock) {
    const manifest = declaredManifest(vendoredFolderOf(root, locked), files);
    if (manifest !== undefined) {
      known.set(copy, { manifest, pinned: locked.source });
    }
  }
  return known;
}
