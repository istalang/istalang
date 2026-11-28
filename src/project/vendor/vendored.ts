/**
 * The copies the lock and `vendor/` give (proposal 18, Vendoring): where each lock entry's files
 * are on disk, whether they still hold what the lock recorded, and the graph's `Known` copies read
 * there, for the resolver (packages/graph/) to resolve the root's links over. This is the one home
 * of the vendored layout, which the loader reads and the package manager writes
 * (cli/commands/packages/vendoring/).
 *
 * - A lock entry's folder is derived from it (packages/hash.ts `packageFolderOf`): a fetched copy's
 *   in `vendor/`, a root's own `Path` package's where it lies, relative to the root.
 * - A copy whose folder holds no manifest, or that its driver doesn't admit, is left out, so
 *   resolving asks for it again (`needs`): the loader reports that as a lock that doesn't match,
 *   and the package manager fetches it. A copy whose manifest is there but doesn't read is
 *   `unreadable`, with the reading that says why, which no fetch can be said to fix. The loader admits what is there; the package manager only
 *   what is intact (`vendoredStateOf`: a fetched copy that still hashes to its entry, a `Path`
 *   folder that is there), the judgement `ista verify` reports too, so `ista vendor` repairs what
 *   `ista verify` finds.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import type { Known, KnownCopy } from '../../packages/graph/graph.ts';
import { contentHash, packageFolderOf } from '../../packages/hash.ts';
import type { Lock, Locked } from '../../packages/lock.ts';
import type { Manifest } from '../../packages/manifest.ts';
import { declaredManifest, type SchemaRead } from '../packages/manifests.ts';
import { diskFiles, type ProjectFiles } from '../project-files.ts';
import { packageFilesIn } from './package-files.ts';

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

/** The copies the lock and `vendor/` give, and those whose manifest is there but doesn't read. */
interface Vendored {
  readonly known: Known;
  /** Each copy whose folder holds a manifest that doesn't read, with that reading. */
  readonly unreadable: ReadonlyMap<CopyPath, UnreadManifest>;
}

/** A manifest that is there but doesn't read: its program says why. */
type UnreadManifest = Extract<SchemaRead<Manifest>, { readonly kind: 'invalid' }>;

/**
 * The copies `lock` pins that `admits` takes, each with the manifest its folder holds, and those
 * whose manifest doesn't read, which no fetch can be said to fix.
 */
export function vendoredKnown(
  root: string,
  lock: Lock,
  files: ProjectFiles = diskFiles,
  admits: Admits = everyEntry,
): Vendored {
  const known = new Map<CopyPath, KnownCopy>();
  const unreadable = new Map<CopyPath, UnreadManifest>();
  for (const [copy, locked] of lock) {
    const read = admits(copy, locked)
      ? declaredManifest(vendoredFolderOf(root, locked), files)
      : undefined;
    if (read?.kind === 'read') {
      known.set(copy, { manifest: read.value, pinned: locked.source });
    } else if (read?.kind === 'invalid') {
      unreadable.set(copy, read);
    }
  }
  return { known, unreadable };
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
function isVendored(root: string, folder: string): boolean {
  return existsSync(folderPathOf(root, folder));
}

/** How a lock entry's folder stands against the entry: the one judgement the loader and `verify` share. */
export type VendoredState =
  | { readonly kind: 'missing' | 'differs' | 'intact' }
  | { readonly kind: 'linked'; readonly link: string };

/**
 * How `locked`'s folder stands: missing, holding a symbolic link, holding files that don't hash to
 * the entry, or intact. A root's own `Path` folder is intact when it is there: the lock records no
 * hash of it.
 */
export function vendoredStateOf(root: string, locked: Locked): VendoredState {
  const folder = packageFolderOf(locked);
  if (!isVendored(root, folder)) {
    return { kind: 'missing' };
  }
  if (locked.source.kind !== 'git') {
    return { kind: 'intact' };
  }
  const walked = packageFilesIn(folderPathOf(root, folder));
  if (walked.kind === 'linked') {
    return walked;
  }
  return { kind: contentHash(walked.value) === locked.source.hash ? 'intact' : 'differs' };
}

/** Whether `locked`'s folder still holds what the lock recorded. */
export function isIntact(root: string, locked: Locked): boolean {
  return vendoredStateOf(root, locked).kind === 'intact';
}
